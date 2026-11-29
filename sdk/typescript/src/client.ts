import type {
  FetchLike,
  HttpEventPayload,
  IngestBatchPayload,
  LlmSpanPayload,
  TelemetryConfig,
} from "./types.js";

function resolveIngestUrl(endpoint?: string): string {
  const base = (endpoint ?? "http://localhost:8100").replace(/\/+$/, "");
  if (base.endsWith("/api/v1/ingest")) {
    return base;
  }
  return `${base}/api/v1/ingest`;
}

export class TelemetryClient {
  private readonly apiKey: string;
  private readonly ingestUrl: string;
  private readonly batchSize: number;
  private readonly maxQueueSize: number;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  private readonly httpQueue: HttpEventPayload[] = [];
  private readonly llmQueue: LlmSpanPayload[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private flushPromise: Promise<void> | null = null;
  private _droppedCount = 0;

  constructor(config: TelemetryConfig) {
    this.apiKey = config.apiKey;
    this.ingestUrl = resolveIngestUrl(config.endpoint);
    this.batchSize = Math.min(500, Math.max(1, config.batchSize ?? 50));
    this.maxQueueSize = Math.max(1, config.maxQueueSize ?? 1000);
    this.timeoutMs = Math.max(100, config.timeoutMs ?? 2500);
    this.fetchFn =
      config.fetchFn ?? ((input, init) => globalThis.fetch(input, init));

    const flushIntervalMs = config.flushIntervalMs ?? 5000;
    if (flushIntervalMs > 0) {
      this.timer = setInterval(() => {
        void this.flush();
      }, flushIntervalMs);
      if (typeof this.timer.unref === "function") {
        this.timer.unref();
      }
    }
  }

  get queueLength(): number {
    return this.httpQueue.length + this.llmQueue.length;
  }

  get droppedCount(): number {
    return this._droppedCount;
  }

  private enforceQueueCap(): void {
    while (this.queueLength >= this.maxQueueSize) {
      if (this.httpQueue.length >= this.llmQueue.length && this.httpQueue.length > 0) {
        this.httpQueue.shift();
      } else if (this.llmQueue.length > 0) {
        this.llmQueue.shift();
      } else {
        break;
      }
      this._droppedCount += 1;
    }
  }

  recordHttpEvent(event: HttpEventPayload): void {
    try {
      this.enforceQueueCap();
      const sanitized: HttpEventPayload = {
        request_id: String(event.request_id).trim().slice(0, 64),
        method: (String(event.method || "GET").trim().toUpperCase().slice(0, 10)) || "GET",
        route: String(event.route || "/").trim().slice(0, 255) || "/",
        status_code: Math.trunc(Number(event.status_code) || 200),
        latency_ms: Math.max(0, Number(event.latency_ms) || 0),
        timestamp: event.timestamp ?? new Date().toISOString(),
      };
      if (event.error_message !== undefined) {
        sanitized.error_message = String(event.error_message).slice(0, 4000);
      }
      if (event.stack_trace !== undefined) {
        sanitized.stack_trace = String(event.stack_trace).slice(0, 16000);
      }
      this.httpQueue.push(sanitized);
      if (this.queueLength >= this.batchSize) {
        void this.flush();
      }
    } catch {
      // Telemetry must never disrupt the host application.
    }
  }

  recordLlmSpan(span: LlmSpanPayload): void {
    try {
      this.enforceQueueCap();
      const sanitized: LlmSpanPayload = {
        span_id: String(span.span_id).trim().slice(0, 64),
        "gen_ai.provider.name": String(span["gen_ai.provider.name"]).trim().slice(0, 80),
        "gen_ai.request.model": String(span["gen_ai.request.model"]).trim().slice(0, 120),
        "gen_ai.usage.input_tokens": Math.max(
          0,
          Math.trunc(Number(span["gen_ai.usage.input_tokens"]) || 0)
        ),
        "gen_ai.usage.output_tokens": Math.max(
          0,
          Math.trunc(Number(span["gen_ai.usage.output_tokens"]) || 0)
        ),
        "gen_ai.client.operation.duration": Math.max(
          0,
          Number(span["gen_ai.client.operation.duration"]) || 0
        ),
        status: span.status === "error" ? "error" : "ok",
        timestamp: span.timestamp ?? new Date().toISOString(),
      };
      if (span.request_id !== undefined) {
        sanitized.request_id = String(span.request_id).trim().slice(0, 64);
      }
      if (span.error_message !== undefined) {
        sanitized.error_message = String(span.error_message).slice(0, 4000);
      }
      this.llmQueue.push(sanitized);
      if (this.queueLength >= this.batchSize) {
        void this.flush();
      }
    } catch {
      // Telemetry must never disrupt the host application.
    }
  }

  private async drainLoop(): Promise<void> {
    try {
      while (this.queueLength > 0) {
        const httpBatch = this.httpQueue.splice(0, this.batchSize);
        const remaining = Math.max(0, this.batchSize - httpBatch.length);
        const llmBatch =
          remaining > 0 ? this.llmQueue.splice(0, remaining) : [];

        const payload: IngestBatchPayload = {
          http_events: httpBatch,
          llm_spans: llmBatch,
        };

        const signal =
          typeof AbortSignal !== "undefined" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(this.timeoutMs)
            : undefined;

        await this.fetchFn(this.ingestUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-Key": this.apiKey,
          },
          body: JSON.stringify(payload),
          signal,
        });
      }
    } catch {
      // Silently swallow network/server failures so host app remains unaffected.
    } finally {
      this.flushPromise = null;
    }
  }

  async flush(): Promise<void> {
    if (this.flushPromise !== null) {
      await this.flushPromise;
      if (this.queueLength === 0) {
        return;
      }
    }
    if (this.queueLength === 0) {
      return;
    }
    this.flushPromise = this.drainLoop();
    await this.flushPromise;
  }

  async shutdown(): Promise<void> {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.flushPromise !== null) {
      await this.flushPromise;
    }
    await this.flush();
  }
}
