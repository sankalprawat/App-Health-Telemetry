export interface RequestOptions {
  signal?: AbortSignal;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
}

export interface Project {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  is_demo: boolean;
  github_repo: string | null;
  github_branch: string;
  has_github_pat: boolean;
  last_synced_at: string | null;
  created_at: string;
}

export interface ApiKeyItem {
  id: string;
  project_id: string;
  name: string;
  key_prefix: string;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface ApiKeyCreated extends ApiKeyItem {
  raw_key: string;
}

export type TimeWindow = "1h" | "6h" | "24h" | "7d" | "30d";

export interface TimeSeriesPoint {
  timestamp: string;
  request_count: number;
  error_4xx_count: number;
  error_5xx_count: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  llm_tokens: number;
  llm_cost_usd: number;
}

export interface OverviewMetricsResponse {
  window: string;
  total_requests: number;
  error_4xx_count: number;
  error_5xx_count: number;
  error_rate_pct: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  open_incidents_count: number;
  total_llm_spans: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_llm_cost_usd: number;
  timeseries: TimeSeriesPoint[];
}

export interface RouteMetricItem {
  route: string;
  method: string;
  request_count: number;
  error_count: number;
  error_rate_pct: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  llm_span_count: number;
  llm_cost_usd: number;
}

export interface LlmModelBreakdown {
  provider: string;
  model: string;
  span_count: number;
  error_count: number;
  input_tokens: number;
  output_tokens: number;
  total_cost_usd: number;
  avg_duration_s: number;
}

export interface LlmSpanRead {
  id: string;
  request_id: string | null;
  route: string | null;
  span_id: string;
  gen_ai_provider_name: string;
  gen_ai_request_model: string;
  gen_ai_usage_input_tokens: number;
  gen_ai_usage_output_tokens: number;
  gen_ai_client_operation_duration: number;
  estimated_cost_usd: number;
  status: string;
  error_message: string | null;
  timestamp: string;
}

export interface LlmTimeSeriesPoint {
  timestamp: string;
  llm_tokens: number;
  llm_cost_usd: number;
}

export interface LlmMetricsResponse {
  window: string;
  total_spans: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cost_usd: number;
  by_model: LlmModelBreakdown[];
  recent_spans: LlmSpanRead[];
  timeseries: LlmTimeSeriesPoint[];
}

export type IncidentStatus = "open" | "resolved" | "ignored";

export interface IncidentRead {
  id: string;
  project_id: string;
  fingerprint: string;
  title: string;
  error_type: string;
  route: string;
  sample_stack_trace: string | null;
  status: IncidentStatus;
  occurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
}

export interface HttpEventSample {
  id: string;
  request_id: string;
  method: string;
  route: string;
  status_code: number;
  latency_ms: number;
  error_message: string | null;
  stack_trace: string | null;
  timestamp: string;
}

export interface IncidentDetailResponse {
  incident: IncidentRead;
  recent_events: HttpEventSample[];
  linked_llm_spans: LlmSpanRead[];
}

export interface GitCommitRead {
  id: string;
  project_id: string;
  commit_sha: string;
  branch: string;
  author_name: string;
  message: string;
  diff_summary: string | null;
  files_changed: Array<{
    filename: string;
    status: string;
    additions: number;
    deletions: number;
  }> | null;
  committed_at: string;
}

export interface GitSyncResponse {
  synced_count: number;
  not_modified: boolean;
  etag: string | null;
  last_synced_at: string | null;
  commits: GitCommitRead[];
}

export type ProviderPreset = "openai" | "anthropic" | "gemini" | "custom";

export interface AiConfigRead {
  configured: boolean;
  provider_preset: ProviderPreset | null;
  base_url: string | null;
  model_name: string | null;
  has_saved_key: boolean;
  updated_at: string | null;
}

export interface AiConfigUpsert {
  provider_preset: ProviderPreset;
  base_url?: string;
  model_name: string;
  api_key: string;
}

export interface SessionAiCredentials {
  provider_preset: ProviderPreset;
  base_url?: string;
  model_name: string;
  api_key: string;
}

export interface EvidenceSource {
  source_type: string;
  source_id: string;
  score: number;
  excerpt: string;
  metadata: Record<string, unknown> | null;
}

export interface DiagnosticResponse {
  summary: string;
  suspected_weak_points: string[];
  correlated_commits: string[];
  recommended_actions: string[];
  evidence_sources: EvidenceSource[];
  model_used: string;
  used_session_key: boolean;
}

export type ChaosScenario = "503_spike" | "latency_regression" | "token_leak";

export interface DemoSeedResponse {
  project_id: string;
  project_name: string;
  http_events_seeded: number;
  llm_spans_seeded: number;
  incidents_seeded: number;
  commits_seeded: number;
  demo_api_key_prefix: string;
}

export interface ChaosInjectResponse {
  project_id: string;
  scenario: ChaosScenario;
  http_events_injected: number;
  llm_spans_injected: number;
  incidents_touched: number;
  suspect_commit_sha: string;
  suspect_commit_message: string;
}

export interface DeployMarker {
  timestamp: string;
  label: string;
}
