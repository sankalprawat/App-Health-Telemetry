import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import test from "node:test";
import {
  expressMiddleware,
  TelemetryClient,
  traceLlmCall,
  withTelemetry,
} from "../index.js";
import type { IngestBatchPayload } from "../types.js";

test("batches and flushes events with X-API-Key header", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  let seenApiKey: string | undefined;

  const client = new TelemetryClient({
    apiKey: "aht_live_ts_test",
    endpoint: "http://localhost:8000",
    batchSize: 2,
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      seenApiKey = headers["X-API-Key"];
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  client.recordHttpEvent({
    request_id: "r1",
    method: "GET",
    route: "/api/health",
    status_code: 200,
    latency_ms: 12.3,
  });
  assert.equal(sentBatches.length, 0);

  client.recordHttpEvent({
    request_id: "r2",
    method: "POST",
    route: "/api/orders",
    status_code: 201,
    latency_ms: 45.6,
  });

  // Allow microtask flush triggered by batchSize === 2 to settle
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(seenApiKey, "aht_live_ts_test");
  assert.equal(sentBatches.length, 1);
  assert.equal(sentBatches[0].http_events.length, 2);
  await client.shutdown();
});

test("enforces maxQueueSize cap and drops oldest events without crashing", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  const client = new TelemetryClient({
    apiKey: "aht_live_cap",
    batchSize: 100,
    maxQueueSize: 3,
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  for (let i = 1; i <= 5; i += 1) {
    client.recordHttpEvent({
      request_id: `req-${i}`,
      method: "GET",
      route: "/api/items",
      status_code: 200,
      latency_ms: i,
    });
  }

  assert.equal(client.queueLength, 3);
  assert.equal(client.droppedCount, 2);
  await client.flush();
  assert.equal(
    sentBatches[0].http_events.map((e) => e.request_id).join(","),
    "req-3,req-4,req-5"
  );
  await client.shutdown();
});

test("silently swallows network failures during flush", async () => {
  const client = new TelemetryClient({
    apiKey: "aht_live_err",
    flushIntervalMs: 0,
    fetchFn: async () => {
      throw new Error("ECONNREFUSED");
    },
  });

  client.recordHttpEvent({
    request_id: "r-err",
    method: "GET",
    route: "/api/down",
    status_code: 200,
    latency_ms: 5,
  });

  await assert.doesNotReject(() => client.flush());
  await client.shutdown();
});

test("withTelemetry correlates request_id with nested traceLlmCall and captures errors", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  const client = new TelemetryClient({
    apiKey: "aht_live_corr",
    flushIntervalMs: 0,
    batchSize: 50,
    fetchFn: async (_url, init) => {
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  const handler = withTelemetry(client, "/api/chat", async () => {
    const llmResult = await traceLlmCall(
      client,
      { provider: "openai", model: "gpt-4o-mini" },
      async () => ({
        usage: { prompt_tokens: 120, completion_tokens: 45 },
      })
    );
    return { status: 200, body: llmResult };
  });

  const res = await handler({ method: "POST" });
  assert.equal(res.status, 200);

  const failingHandler = withTelemetry(client, "/api/fail", async () => {
    throw new Error("Upstream database timeout");
  });
  await assert.rejects(() => failingHandler({ method: "GET" }), /Upstream database timeout/);

  await client.flush();
  assert.equal(sentBatches.length, 1);
  const batch = sentBatches[0];
  assert.equal(batch.http_events.length, 2);
  assert.equal(batch.llm_spans.length, 1);

  const chatHttp = batch.http_events[0];
  const chatSpan = batch.llm_spans[0];
  assert.equal(chatSpan.request_id, chatHttp.request_id);
  assert.equal(chatSpan["gen_ai.provider.name"], "openai");
  assert.equal(chatSpan["gen_ai.request.model"], "gpt-4o-mini");
  assert.equal(chatSpan["gen_ai.usage.input_tokens"], 120);
  assert.equal(chatSpan["gen_ai.usage.output_tokens"], 45);

  const failHttp = batch.http_events[1];
  assert.equal(failHttp.status_code, 500);
  assert.match(failHttp.stack_trace ?? "", /Upstream database timeout/);
  await client.shutdown();
});

test("expressMiddleware records HTTP events and propagates request_id", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  const client = new TelemetryClient({
    apiKey: "aht_live_exp",
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  const mw = expressMiddleware(client);
  const res = new EventEmitter() as EventEmitter & { statusCode: number };
  res.statusCode = 201;

  mw(
    {
      method: "post",
      route: { path: "/api/widgets/:id" },
      headers: { "x-request-id": "exp-req-42" },
    },
    res,
    () => {
      res.emit("finish");
    }
  );

  await client.flush();
  assert.equal(sentBatches[0].http_events.length, 1);
  assert.equal(sentBatches[0].http_events[0].request_id, "exp-req-42");
  assert.equal(sentBatches[0].http_events[0].route, "/api/widgets/:id");
  assert.equal(sentBatches[0].http_events[0].status_code, 201);
  await client.shutdown();
});

test("expressMiddleware preserves baseUrl on mounted routers", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  const client = new TelemetryClient({
    apiKey: "aht_live_exp_mount",
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  const mw = expressMiddleware(client);
  const res = new EventEmitter() as EventEmitter & { statusCode: number };
  res.statusCode = 200;

  mw(
    {
      method: "GET",
      baseUrl: "/api/v1/users",
      route: { path: "/:id" },
      headers: { "x-request-id": "x".repeat(120) },
    },
    res,
    () => {
      res.emit("finish");
    }
  );

  await client.flush();
  assert.equal(sentBatches[0].http_events[0].route, "/api/v1/users/:id");
  assert.equal(sentBatches[0].http_events[0].request_id.length, 64);
  await client.shutdown();
});

test("traceLlmCall isolates extractUsage errors and clamps invalid tokens", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  const client = new TelemetryClient({
    apiKey: "aht_live_llm_guard",
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  const out = await traceLlmCall(
    client,
    {
      provider: "openai",
      model: "gpt-4o-mini",
      extractUsage: () => {
        throw new Error("usage parser crash");
      },
    },
    async () => ({ text: "hello" })
  );
  assert.deepEqual(out, { text: "hello" });

  await traceLlmCall(
    client,
    {
      provider: "openai",
      model: "gpt-4o-mini",
      extractUsage: () => ({ inputTokens: -15, outputTokens: Number.NaN }),
    },
    async () => ({ text: "world" })
  );

  await client.flush();
  assert.equal(sentBatches[0].llm_spans.length, 2);
  assert.equal(sentBatches[0].llm_spans[0].status, "ok");
  assert.equal(sentBatches[0].llm_spans[0]["gen_ai.usage.input_tokens"], 0);
  assert.equal(sentBatches[0].llm_spans[1]["gen_ai.usage.input_tokens"], 0);
  assert.equal(sentBatches[0].llm_spans[1]["gen_ai.usage.output_tokens"], 0);
  await client.shutdown();
});

test("shutdown awaits in-flight flush and drains trailing events, and truncates oversized fields", async () => {
  const sentBatches: IngestBatchPayload[] = [];
  let releaseFirstFetch!: () => void;
  const firstFetchGate = new Promise<void>((resolve) => {
    releaseFirstFetch = resolve;
  });
  let fetchCalls = 0;

  const client = new TelemetryClient({
    apiKey: "aht_live_shutdown",
    batchSize: 9999,
    flushIntervalMs: 0,
    fetchFn: async (_url, init) => {
      fetchCalls += 1;
      if (fetchCalls === 1) {
        await firstFetchGate;
      }
      sentBatches.push(JSON.parse(String(init?.body)) as IngestBatchPayload);
      return { ok: true, status: 202 };
    },
  });

  client.recordHttpEvent({
    request_id: "a".repeat(100),
    method: "POST",
    route: "/" + "b".repeat(400),
    status_code: 500,
    latency_ms: 12,
    error_message: "c".repeat(5000),
    stack_trace: "d".repeat(20000),
  });

  const inFlight = client.flush();
  // Queue a second event while first flush is still in flight
  client.recordHttpEvent({
    request_id: "trailing-req",
    method: "GET",
    route: "/trailing",
    status_code: 200,
    latency_ms: 3,
  });

  const shutdownPromise = client.shutdown();
  releaseFirstFetch();
  await Promise.all([inFlight, shutdownPromise]);

  const allEvents = sentBatches.flatMap((b) => b.http_events);
  assert.equal(allEvents.length, 2);
  assert.equal(allEvents[0].request_id.length, 64);
  assert.equal(allEvents[0].route.length, 255);
  assert.equal((allEvents[0].error_message ?? "").length, 4000);
  assert.equal((allEvents[0].stack_trace ?? "").length, 16000);
  assert.equal(allEvents[1].request_id, "trailing-req");
});
