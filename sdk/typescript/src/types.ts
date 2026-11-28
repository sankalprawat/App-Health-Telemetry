export interface HttpEventPayload {
  request_id: string;
  method: string;
  route: string;
  status_code: number;
  latency_ms: number;
  error_message?: string;
  stack_trace?: string;
  timestamp?: string;
}

export interface LlmSpanPayload {
  request_id?: string;
  span_id: string;
  "gen_ai.provider.name": string;
  "gen_ai.request.model": string;
  "gen_ai.usage.input_tokens": number;
  "gen_ai.usage.output_tokens": number;
  "gen_ai.client.operation.duration": number;
  status?: "ok" | "error";
  error_message?: string;
  timestamp?: string;
}

export interface IngestBatchPayload {
  http_events: HttpEventPayload[];
  llm_spans: LlmSpanPayload[];
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<{ ok: boolean; status: number }>;

export interface TelemetryConfig {
  /** Project API key generated in the AppHealthTele dashboard (aht_live_...) */
  apiKey: string;
  /** Base URL (e.g. http://localhost:8000) or full /api/v1/ingest endpoint */
  endpoint?: string;
  /** Flush when queued items reach this threshold (default: 50) */
  batchSize?: number;
  /** Periodic flush interval in milliseconds (default: 5000) */
  flushIntervalMs?: number;
  /** Hard cap on combined RAM queue size to prevent memory leaks (default: 1000) */
  maxQueueSize?: number;
  /** Outbound HTTP timeout in milliseconds (default: 2500) */
  timeoutMs?: number;
  /** Optional custom fetch implementation (useful for testing) */
  fetchFn?: FetchLike;
}
