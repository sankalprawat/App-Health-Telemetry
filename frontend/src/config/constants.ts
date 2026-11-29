import type { ProviderPreset, TimeWindow } from "@/services/types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8100";

export const STORAGE_KEYS = {
  accessToken: "aht_access_token",
  activeProjectId: "aht_active_project_id",
  theme: "aht_theme",
} as const;

export type ThemeId = "light" | "dark" | "default";

export interface ThemeOption {
  id: ThemeId;
  label: string;
  swatchBg: string;
  swatchAccent: string;
}

export const THEME_OPTIONS: ReadonlyArray<ThemeOption> = [
  {
    id: "light",
    label: "AppTele - Light",
    swatchBg: "#F7F6FA",
    swatchAccent: "#6C5FC7",
  },
  {
    id: "dark",
    label: "AppTele - Dark",
    swatchBg: "#09090B",
    swatchAccent: "#3B82F6",
  },
  {
    id: "default",
    label: "AppTele - Default",
    swatchBg: "#151021",
    swatchAccent: "#7C5CFF",
  },
];

export const TIME_WINDOW_OPTIONS: ReadonlyArray<{
  value: TimeWindow;
  label: string;
}> = [
  { value: "1h", label: "1h" },
  { value: "6h", label: "6h" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
];

export interface NavItemConfig {
  href: string;
  label: string;
  pageTitle: string;
}

export const NAV_ITEMS: ReadonlyArray<NavItemConfig> = [
  { href: "/dashboard", label: "Overview", pageTitle: "Overview" },
  { href: "/dashboard/llm", label: "LLM Usage", pageTitle: "LLM Usage" },
  {
    href: "/dashboard/incidents",
    label: "Incidents",
    pageTitle: "Incidents",
  },
  {
    href: "/dashboard/diagnostics",
    label: "Diagnostics",
    pageTitle: "RAG Diagnostics",
  },
  {
    href: "/dashboard/settings",
    label: "Settings",
    pageTitle: "Project Settings",
  },
];

export const PRESET_DEFAULT_MODELS: Record<ProviderPreset, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-latest",
  gemini: "gemini-2.5-flash",
  custom: "meta-llama/llama-3.3-70b-instruct",
};

export const DIAGNOSTIC_QUICK_PROMPTS: readonly string[] = [
  "Why did p95 latency spike?",
  "Which commit correlates with 5xx errors?",
  "What is driving LLM token spend?",
  "Summarize the highest-impact open incidents",
];

export const SDK_SNIPPETS = {
  ts: `import { TelemetryClient, withTelemetry, traceLlmCall } from "@apphealthtele/sdk";

const telemetry = new TelemetryClient({
  apiKey: process.env.APPHEALTHTELE_API_KEY!,
  endpoint: "${API_BASE_URL}",
});

export const POST = withTelemetry(telemetry, "/api/chat", async (req) => {
  const result = await traceLlmCall(
    telemetry,
    { provider: "openai", model: "gpt-4o-mini" },
    () => callOpenAI(req)
  );
  return Response.json(result);
});`,
  py: `from fastapi import FastAPI
from apphealthtele_sdk import AppHealthMiddleware, TelemetryClient, trace_llm_call

telemetry = TelemetryClient(api_key="aht_live_...", endpoint="${API_BASE_URL}")
app = FastAPI()
app.add_middleware(AppHealthMiddleware, client=telemetry)

@app.post("/chat")
async def chat():
    with trace_llm_call(telemetry, provider="openai", model="gpt-4o-mini") as span:
        resp = await call_llm()
        span.record_response(resp)
    return {"ok": True}`,
} as const;
