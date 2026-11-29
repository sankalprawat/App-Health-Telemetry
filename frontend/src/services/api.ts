import { request } from "@/services/http";
import type {
  AiConfigRead,
  AiConfigUpsert,
  ApiKeyCreated,
  ApiKeyItem,
  ChaosInjectResponse,
  ChaosScenario,
  DemoSeedResponse,
  DiagnosticResponse,
  GitCommitRead,
  GitSyncResponse,
  IncidentDetailResponse,
  IncidentRead,
  IncidentStatus,
  LlmMetricsResponse,
  OverviewMetricsResponse,
  Project,
  RequestOptions,
  RouteMetricItem,
  SessionAiCredentials,
  TimeWindow,
  TokenResponse,
  UserProfile,
} from "@/services/types";

export const api = {
  signup: (payload: { email: string; password: string; full_name?: string }) =>
    request<TokenResponse>(
      "/auth/signup",
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  login: (payload: { email: string; password: string }) =>
    request<TokenResponse>(
      "/auth/login",
      { method: "POST", body: JSON.stringify(payload) },
      false
    ),

  me: (options?: RequestOptions) =>
    request<UserProfile>("/auth/me", { signal: options?.signal }),

  listProjects: (options?: RequestOptions) =>
    request<Project[]>("/projects", { signal: options?.signal }),

  createProject: (payload: {
    name: string;
    github_repo?: string;
    github_branch?: string;
  }) =>
    request<Project>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateProject: (
    projectId: string,
    payload: {
      name?: string;
      github_repo?: string;
      github_branch?: string;
      github_pat?: string;
    }
  ) =>
    request<Project>(`/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteProject: (projectId: string) =>
    request<void>(`/projects/${projectId}`, { method: "DELETE" }),

  listApiKeys: (projectId: string, options?: RequestOptions) =>
    request<ApiKeyItem[]>(`/projects/${projectId}/keys`, {
      signal: options?.signal,
    }),

  createApiKey: (projectId: string, name: string) =>
    request<ApiKeyCreated>(`/projects/${projectId}/keys`, {
      method: "POST",
      body: JSON.stringify({ name }),
    }),

  revokeApiKey: (projectId: string, keyId: string) =>
    request<void>(`/projects/${projectId}/keys/${keyId}`, {
      method: "DELETE",
    }),

  getOverviewMetrics: (
    projectId: string,
    window: TimeWindow,
    options?: RequestOptions
  ) =>
    request<OverviewMetricsResponse>(
      `/projects/${projectId}/metrics/overview?window=${encodeURIComponent(window)}`,
      { signal: options?.signal }
    ),

  getRouteMetrics: (
    projectId: string,
    window: TimeWindow,
    options?: RequestOptions
  ) =>
    request<RouteMetricItem[]>(
      `/projects/${projectId}/metrics/routes?window=${encodeURIComponent(window)}`,
      { signal: options?.signal }
    ),

  getLlmMetrics: (
    projectId: string,
    window: TimeWindow,
    options?: RequestOptions
  ) =>
    request<LlmMetricsResponse>(
      `/projects/${projectId}/metrics/llm?window=${encodeURIComponent(window)}`,
      { signal: options?.signal }
    ),

  listIncidents: (
    projectId: string,
    status?: IncidentStatus,
    options?: RequestOptions
  ) =>
    request<IncidentRead[]>(
      status
        ? `/projects/${projectId}/incidents?status=${encodeURIComponent(status)}`
        : `/projects/${projectId}/incidents`,
      { signal: options?.signal }
    ),

  getIncidentDetail: (
    projectId: string,
    incidentId: string,
    options?: RequestOptions
  ) =>
    request<IncidentDetailResponse>(
      `/projects/${projectId}/incidents/${incidentId}`,
      { signal: options?.signal }
    ),

  updateIncidentStatus: (
    projectId: string,
    incidentId: string,
    status: IncidentStatus
  ) =>
    request<IncidentRead>(`/projects/${projectId}/incidents/${incidentId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  listGitCommits: (
    projectId: string,
    window: TimeWindow,
    options?: RequestOptions
  ) =>
    request<GitCommitRead[]>(
      `/projects/${projectId}/git/commits?window=${encodeURIComponent(window)}`,
      { signal: options?.signal }
    ),

  syncGitCommits: (projectId: string) =>
    request<GitSyncResponse>(`/projects/${projectId}/git/sync`, {
      method: "POST",
    }),

  getAiConfig: (projectId: string, options?: RequestOptions) =>
    request<AiConfigRead>(`/projects/${projectId}/ai/config`, {
      signal: options?.signal,
    }),

  saveAiConfig: (projectId: string, payload: AiConfigUpsert) =>
    request<AiConfigRead>(`/projects/${projectId}/ai/config`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  deleteAiConfig: (projectId: string) =>
    request<void>(`/projects/${projectId}/ai/config`, {
      method: "DELETE",
    }),

  pinpointWeakPoints: (
    projectId: string,
    payload: { window: TimeWindow; session_ai?: SessionAiCredentials },
    options?: RequestOptions
  ) =>
    request<DiagnosticResponse>(`/projects/${projectId}/diagnostics/pinpoint`, {
      method: "POST",
      body: JSON.stringify(payload),
      signal: options?.signal,
    }),

  askDiagnostics: (
    projectId: string,
    payload: {
      question: string;
      window: TimeWindow;
      session_ai?: SessionAiCredentials;
    },
    options?: RequestOptions
  ) =>
    request<DiagnosticResponse>(`/projects/${projectId}/diagnostics/ask`, {
      method: "POST",
      body: JSON.stringify(payload),
      signal: options?.signal,
    }),

  seedDemoProject: () =>
    request<DemoSeedResponse>("/demo/seed", { method: "POST" }),

  injectChaos: (projectId: string, scenario: ChaosScenario) =>
    request<ChaosInjectResponse>(`/projects/${projectId}/chaos`, {
      method: "POST",
      body: JSON.stringify({ scenario }),
    }),
};
