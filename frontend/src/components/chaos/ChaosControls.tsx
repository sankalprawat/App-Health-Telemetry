"use client";

import { useEffect, useRef, useState } from "react";
import { Coins, Flame, Gauge, ServerCrash } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { api, ChaosInjectResponse, ChaosScenario } from "@/lib/api";

export function ChaosControls() {
  const { selectedProjectId, triggerRefresh } = useDashboard();
  const [activeScenario, setActiveScenario] = useState<ChaosScenario | null>(
    null
  );
  const [lastResult, setLastResult] = useState<ChaosInjectResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeProjectIdRef = useRef(selectedProjectId);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
    setLastResult(null);
    setError(null);
  }, [selectedProjectId]);

  async function handleInject(scenario: ChaosScenario) {
    const targetProjectId = selectedProjectId;
    if (!targetProjectId) return;
    setActiveScenario(scenario);
    setError(null);
    try {
      const res = await api.injectChaos(targetProjectId, scenario);
      if (activeProjectIdRef.current !== targetProjectId) return;
      setLastResult(res);
      triggerRefresh();
    } catch (err) {
      if (activeProjectIdRef.current !== targetProjectId) return;
      setError(
        err instanceof Error ? err.message : "Failed to inject chaos scenario."
      );
    } finally {
      setActiveScenario(null);
    }
  }

  return (
    <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 dark:bg-amber-500/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Flame className="h-4 w-4 shrink-0 text-amber-500" />
          <div className="min-w-0">
            <h2 className="text-xs font-semibold tracking-tight">
              Chaos Mode Controls (Live Portfolio Showcase)
            </h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
              Inject synthetic telemetry + a suspect Git commit to watch charts,
              incidents, and RAG diagnostics react in real time.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={activeScenario !== null}
            onClick={() => void handleInject("503_spike")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-white px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-500/10 disabled:opacity-50 dark:bg-zinc-900 dark:text-red-400"
          >
            <ServerCrash className="h-3.5 w-3.5" />
            {activeScenario === "503_spike" ? "Injecting..." : "Inject 503 Spike"}
          </button>

          <button
            type="button"
            disabled={activeScenario !== null}
            onClick={() => void handleInject("latency_regression")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-white px-3 py-1.5 text-xs font-medium text-amber-600 transition hover:bg-amber-500/10 disabled:opacity-50 dark:bg-zinc-900 dark:text-amber-400"
          >
            <Gauge className="h-3.5 w-3.5" />
            {activeScenario === "latency_regression"
              ? "Simulating..."
              : "Simulate Latency Regression"}
          </button>

          <button
            type="button"
            disabled={activeScenario !== null}
            onClick={() => void handleInject("token_leak")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-500/30 bg-white px-3 py-1.5 text-xs font-medium text-purple-600 transition hover:bg-purple-500/10 disabled:opacity-50 dark:bg-zinc-900 dark:text-purple-400"
          >
            <Coins className="h-3.5 w-3.5" />
            {activeScenario === "token_leak"
              ? "Simulating..."
              : "Simulate Token Leak"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2.5 text-xs text-red-500">
          {error}
        </p>
      )}

      {lastResult && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white/80 px-3 py-2 text-[11px] dark:border-zinc-800 dark:bg-zinc-950/80">
          <span className="min-w-0 break-words">
            Injected{" "}
            <strong className="tabular-nums">
              {lastResult.http_events_injected}
            </strong>{" "}
            HTTP events,{" "}
            <strong className="tabular-nums">
              {lastResult.llm_spans_injected}
            </strong>{" "}
            LLM spans, and suspect commit{" "}
            <code className="rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-sky-500">
              {lastResult.suspect_commit_sha.slice(0, 7)}
            </code>{" "}
            ({lastResult.suspect_commit_message}).
          </span>
        </div>
      )}
    </section>
  );
}
