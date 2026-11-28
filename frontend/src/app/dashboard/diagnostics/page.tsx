"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  GitCommitHorizontal,
  KeyRound,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ChaosControls } from "@/components/chaos/ChaosControls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import {
  AiConfigRead,
  api,
  DiagnosticResponse,
  isAbortError,
  ProviderPreset,
  SessionAiCredentials,
} from "@/lib/api";

const PRESET_DEFAULT_MODELS: Record<ProviderPreset, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-latest",
  gemini: "gemini-2.5-flash",
  custom: "meta-llama/llama-3.3-70b-instruct",
};

export default function DiagnosticsPage() {
  const { selectedProjectId, window: timeWindow } = useDashboard();
  const [aiConfig, setAiConfig] = useState<AiConfigRead | null>(null);
  const [useSessionOnly, setUseSessionOnly] = useState(false);

  const [sessionPreset, setSessionPreset] = useState<ProviderPreset>("openai");
  const [sessionModel, setSessionModel] = useState("gpt-4o-mini");
  const [sessionBaseUrl, setSessionBaseUrl] = useState("");
  const [sessionKey, setSessionKey] = useState("");

  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DiagnosticResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeProjectIdRef = useRef(selectedProjectId);
  const diagAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
    if (diagAbortRef.current) {
      diagAbortRef.current.abort();
      diagAbortRef.current = null;
    }
    setRunning(false);
    setResult(null);
    setError(null);
  }, [selectedProjectId]);

  useEffect(() => {
    return () => {
      if (diagAbortRef.current) {
        diagAbortRef.current.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;
    const controller = new AbortController();

    async function loadConfig() {
      try {
        const cfg = await api.getAiConfig(selectedProjectId, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setAiConfig(cfg);
          setUseSessionOnly(!cfg.has_saved_key);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setAiConfig(null);
        setUseSessionOnly(true);
      }
    }

    void loadConfig();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId]);

  function validateSessionCredentials(): string | null {
    if (!useSessionOnly) return null;
    if (!sessionModel.trim()) {
      return "Enter a model name for your session-only BYOK configuration.";
    }
    if (sessionPreset === "custom" && !sessionBaseUrl.trim()) {
      return "Enter a Base URL for custom OpenAI-compatible providers.";
    }
    if (!sessionKey.trim()) {
      return "Enter a session-only API key or switch to your saved BYOK key.";
    }
    return null;
  }

  function buildSessionPayload(): SessionAiCredentials | undefined {
    if (!useSessionOnly) return undefined;
    return {
      provider_preset: sessionPreset,
      model_name: sessionModel.trim(),
      base_url:
        sessionPreset === "custom"
          ? sessionBaseUrl.trim() || undefined
          : undefined,
      api_key: sessionKey.trim(),
    };
  }

  async function handlePinpoint() {
    const targetProjectId = selectedProjectId;
    if (!targetProjectId) return;
    setError(null);

    const validationError = validateSessionCredentials();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (diagAbortRef.current) {
      diagAbortRef.current.abort();
    }
    const controller = new AbortController();
    diagAbortRef.current = controller;

    setRunning(true);
    try {
      const res = await api.pinpointWeakPoints(
        targetProjectId,
        {
          window: timeWindow,
          session_ai: buildSessionPayload(),
        },
        { signal: controller.signal }
      );
      if (
        controller.signal.aborted ||
        activeProjectIdRef.current !== targetProjectId
      ) {
        return;
      }
      setResult(res);
    } catch (err) {
      if (
        controller.signal.aborted ||
        isAbortError(err) ||
        activeProjectIdRef.current !== targetProjectId
      ) {
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to run RAG diagnostics."
      );
    } finally {
      if (
        !controller.signal.aborted &&
        activeProjectIdRef.current === targetProjectId
      ) {
        setRunning(false);
      }
    }
  }

  async function handleAsk(e: FormEvent) {
    e.preventDefault();
    const targetProjectId = selectedProjectId;
    if (!targetProjectId || !question.trim()) return;
    setError(null);

    const validationError = validateSessionCredentials();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (diagAbortRef.current) {
      diagAbortRef.current.abort();
    }
    const controller = new AbortController();
    diagAbortRef.current = controller;

    setRunning(true);
    try {
      const res = await api.askDiagnostics(
        targetProjectId,
        {
          question: question.trim(),
          window: timeWindow,
          session_ai: buildSessionPayload(),
        },
        { signal: controller.signal }
      );
      if (
        controller.signal.aborted ||
        activeProjectIdRef.current !== targetProjectId
      ) {
        return;
      }
      setResult(res);
    } catch (err) {
      if (
        controller.signal.aborted ||
        isAbortError(err) ||
        activeProjectIdRef.current !== targetProjectId
      ) {
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to run diagnostic query."
      );
    } finally {
      if (
        !controller.signal.aborted &&
        activeProjectIdRef.current === targetProjectId
      ) {
        setRunning(false);
      }
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">
            Incident-First RAG Diagnostics (Optional BYOK)
          </h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Combines live SQL rollups + local FastEmbed pgvector matches and
            routes compact context through LiteLLM.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handlePinpoint()}
          disabled={running}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-emerald-500 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {running ? "Analyzing..." : "Pinpoint Weak Points"}
        </button>
      </div>

      <ChaosControls />

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
            <KeyRound className="h-4 w-4 shrink-0 text-sky-500" />
            <span className="font-medium">BYOK Key Source:</span>
            {aiConfig?.has_saved_key ? (
              <span
                title={`Saved (${aiConfig.provider_preset}/${aiConfig.model_name})`}
                className="inline-flex max-w-xs items-center gap-1 truncate rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500"
              >
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  Saved ({aiConfig.provider_preset}/{aiConfig.model_name})
                </span>
              </span>
            ) : (
              <span className="text-zinc-600 dark:text-zinc-400">
                No key saved in DB ·{" "}
                <Link
                  href="/dashboard/settings"
                  className="text-emerald-500 hover:underline"
                >
                  Save in Settings
                </Link>
              </span>
            )}
          </div>

          <label
            htmlFor="diag-session-toggle"
            className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300"
          >
            <input
              id="diag-session-toggle"
              type="checkbox"
              checked={useSessionOnly}
              onChange={(e) => setUseSessionOnly(e.target.checked)}
              className="rounded border-zinc-400 accent-emerald-600"
            />
            Session-only key (never saved to DB)
          </label>
        </div>

        {useSessionOnly && (
          <div className="mt-4 grid gap-3 border-t border-zinc-200 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-zinc-800">
            <div>
              <label
                htmlFor="diag-session-preset"
                className="mb-1 block text-[11px] text-zinc-600 dark:text-zinc-400"
              >
                Provider Preset
              </label>
              <select
                id="diag-session-preset"
                value={sessionPreset}
                onChange={(e) => {
                  const preset = e.target.value as ProviderPreset;
                  setSessionPreset(preset);
                  setSessionModel(PRESET_DEFAULT_MODELS[preset]);
                  if (preset !== "custom") {
                    setSessionBaseUrl("");
                  }
                }}
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <option value="openai">OpenAI</option>
                <option value="anthropic">Anthropic</option>
                <option value="gemini">Google Gemini</option>
                <option value="custom">Custom (OpenAI-Compatible)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="diag-session-model"
                className="mb-1 block text-[11px] text-zinc-600 dark:text-zinc-400"
              >
                Model Name
              </label>
              <input
                id="diag-session-model"
                type="text"
                value={sessionModel}
                onChange={(e) => setSessionModel(e.target.value)}
                placeholder="gpt-4o-mini"
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label
                htmlFor="diag-session-base-url"
                className="mb-1 block text-[11px] text-zinc-600 dark:text-zinc-400"
              >
                Base URL{" "}
                {sessionPreset === "custom"
                  ? "(required)"
                  : "(custom preset only)"}
              </label>
              <input
                id="diag-session-base-url"
                type="url"
                disabled={sessionPreset !== "custom"}
                value={sessionPreset === "custom" ? sessionBaseUrl : ""}
                onChange={(e) => setSessionBaseUrl(e.target.value)}
                placeholder={
                  sessionPreset === "custom"
                    ? "https://openrouter.ai/api/v1"
                    : "Uses official provider endpoint"
                }
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950"
              />
            </div>
            <div>
              <label
                htmlFor="diag-session-key"
                className="mb-1 block text-[11px] text-zinc-600 dark:text-zinc-400"
              >
                Session API Key
              </label>
              <input
                id="diag-session-key"
                type="password"
                value={sessionKey}
                onChange={(e) => setSessionKey(e.target.value)}
                placeholder="sk-..."
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
              />
            </div>
          </div>
        )}
      </section>

      <form onSubmit={handleAsk} className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-400" />
          <input
            type="text"
            aria-label="Ask a diagnostic question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about weak points, e.g. 'Which commit correlates with the /api/checkout 500s?'"
            className="w-full rounded-lg border border-zinc-200 bg-white py-2.5 pr-4 pl-9 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-900"
          />
        </div>
        <button
          type="submit"
          disabled={running || !question.trim()}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white transition hover:bg-zinc-800 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
        >
          <Send className="h-3.5 w-3.5" />
          Ask
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500"
        >
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-5">
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Diagnostic Summary</h3>
              <span className="truncate font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                {result.model_used} ·{" "}
                {result.used_session_key ? "session-only" : "encrypted-saved"}
              </span>
            </div>
            <p className="break-words text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
              {result.summary}
            </p>

            <div className="mt-5 grid gap-4 md:grid-cols-3">
              <div className="min-w-0 rounded-lg border border-zinc-200 p-3.5 dark:border-zinc-800">
                <p className="mb-2 text-[11px] font-semibold text-red-500 uppercase">
                  Suspected Weak Points
                </p>
                <ul className="space-y-1.5 break-words text-xs text-zinc-600 dark:text-zinc-300">
                  {result.suspected_weak_points.map((item, idx) => (
                    <li key={`${item}-${idx}`}>• {item}</li>
                  ))}
                  {result.suspected_weak_points.length === 0 && (
                    <li className="text-zinc-600 dark:text-zinc-400">
                      None highlighted.
                    </li>
                  )}
                </ul>
              </div>

              <div className="min-w-0 rounded-lg border border-zinc-200 p-3.5 dark:border-zinc-800">
                <p className="mb-2 text-[11px] font-semibold text-sky-500 uppercase">
                  Correlated Commits
                </p>
                <ul className="space-y-1.5 break-words text-xs text-zinc-600 dark:text-zinc-300">
                  {result.correlated_commits.map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="flex min-w-0 items-start gap-1.5"
                    >
                      <GitCommitHorizontal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
                      <span className="min-w-0 break-words">{item}</span>
                    </li>
                  ))}
                  {result.correlated_commits.length === 0 && (
                    <li className="text-zinc-600 dark:text-zinc-400">
                      No correlated commits cited.
                    </li>
                  )}
                </ul>
              </div>

              <div className="min-w-0 rounded-lg border border-zinc-200 p-3.5 dark:border-zinc-800">
                <p className="mb-2 text-[11px] font-semibold text-emerald-500 uppercase">
                  Recommended Actions
                </p>
                <ul className="space-y-1.5 break-words text-xs text-zinc-600 dark:text-zinc-300">
                  {result.recommended_actions.map((item, idx) => (
                    <li key={`${item}-${idx}`}>• {item}</li>
                  ))}
                  {result.recommended_actions.length === 0 && (
                    <li className="text-zinc-600 dark:text-zinc-400">
                      No actions listed.
                    </li>
                  )}
                </ul>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
            <h3 className="mb-3 text-sm font-medium">
              Grounded pgvector Evidence ({result.evidence_sources.length})
            </h3>
            <div className="space-y-2.5">
              {result.evidence_sources.map((src, idx) => (
                <div
                  key={`${src.source_id}-${idx}`}
                  className="rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-800"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold uppercase dark:bg-zinc-800">
                      {src.source_type}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-emerald-500">
                      similarity: {src.score.toFixed(3)}
                    </span>
                  </div>
                  <p className="max-h-48 overflow-y-auto break-words text-zinc-600 dark:text-zinc-300">
                    {src.excerpt}
                  </p>
                </div>
              ))}
              {result.evidence_sources.length === 0 && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  No vector chunks matched yet (answered from live SQL rollups).
                </p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
