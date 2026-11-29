import type { IncidentStatus, TimeWindow } from "@/services/types";

export const queryKeys = {
  overview: (projectId: string, window: TimeWindow) =>
    `overview:${projectId}:${window}`,
  routes: (projectId: string, window: TimeWindow) =>
    `routes:${projectId}:${window}`,
  commits: (projectId: string, window: TimeWindow) =>
    `commits:${projectId}:${window}`,
  llm: (projectId: string, window: TimeWindow) =>
    `llm:${projectId}:${window}`,
  incidents: (projectId: string, filter: IncidentStatus | "all") =>
    `incidents:${projectId}:${filter}`,
  incidentDetail: (projectId: string, incidentId: string) =>
    `incident-detail:${projectId}:${incidentId}`,
  aiConfig: (projectId: string) => `ai-config:${projectId}`,
  apiKeys: (projectId: string) => `api-keys:${projectId}`,
} as const;

export const queryPrefixes = {
  overview: (projectId: string) => `overview:${projectId}:`,
  commits: (projectId: string) => `commits:${projectId}:`,
  incidents: (projectId: string) => `incidents:${projectId}:`,
} as const;
