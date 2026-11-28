"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { Coins, Cpu, Layers, Sparkles } from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { api, isAbortError, LlmMetricsResponse } from "@/lib/api";
import {
  formatDateTime,
  formatNumber,
  formatUsd,
} from "@/lib/formatters";

const ChartSkeleton = () => (
  <div className="h-64 w-full animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/50" />
);

const LlmSpendChart = dynamic(
  () => import("@/components/charts/LlmSpendChart"),
  { ssr: false, loading: ChartSkeleton }
);

export default function LlmUsagePage() {
  const { selectedProjectId, window: timeWindow, refreshTick } = useDashboard();
  const [llm, setLlm] = useState<LlmMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const prevProjectIdRef = useRef<string>("");

  useEffect(() => {
    if (!selectedProjectId) return;

    const projectChanged = prevProjectIdRef.current !== selectedProjectId;
    prevProjectIdRef.current = selectedProjectId;
    if (projectChanged) {
      setLlm(null);
    }

    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const llmData = await api.getLlmMetrics(
          selectedProjectId,
          timeWindow,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setLlm(llmData);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(
          err instanceof Error ? err.message : "Failed to load LLM metrics."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId, timeWindow, refreshTick]);

  const showInitialSkeleton = loading && llm === null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500"
        >
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {showInitialSkeleton ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="h-3.5 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="mt-3 h-7 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
            </div>
          ))
        ) : (
          <>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Total LLM Spans</span>
                <Layers className="h-3.5 w-3.5 text-sky-500" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {llm ? formatNumber(llm.total_spans) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Input Tokens</span>
                <Cpu className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {llm ? formatNumber(llm.total_input_tokens) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Output Tokens</span>
                <Sparkles className="h-3.5 w-3.5 text-purple-500" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {llm ? formatNumber(llm.total_output_tokens) : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Estimated Spend</span>
                <Coins className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-semibold tabular-nums">
                {llm ? formatUsd(llm.total_cost_usd) : "—"}
              </p>
            </div>
          </>
        )}
      </div>

      <section className="min-w-0 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-medium">
              Token Burn &amp; Cost Over Time
            </h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
              OpenTelemetry GenAI token consumption and estimated USD spend
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
            {loading && (
              <span className="text-zinc-500 dark:text-zinc-400">
                Syncing...
              </span>
            )}
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              Total tokens
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-purple-500" />
              Cost (USD)
            </span>
          </div>
        </div>
        {showInitialSkeleton ? (
          <ChartSkeleton />
        ) : (
          <LlmSpendChart data={llm?.timeseries ?? []} window={timeWindow} />
        )}
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 className="text-sm font-medium">
            Provider &amp; Model Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-[11px] text-zinc-600 uppercase dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3 font-medium">Provider</th>
                <th className="px-4 py-3 font-medium">Model</th>
                <th className="px-4 py-3 text-right font-medium">Spans</th>
                <th className="px-4 py-3 text-right font-medium">Errors</th>
                <th className="px-4 py-3 text-right font-medium">
                  Input Tokens
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  Output Tokens
                </th>
                <th className="px-4 py-3 text-right font-medium">
                  Avg Duration
                </th>
                <th className="px-5 py-3 text-right font-medium">Total Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {showInitialSkeleton ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-5 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : (
                <>
                  {(llm?.by_model ?? []).map((row) => (
                    <tr
                      key={`${row.provider}-${row.model}`}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                    >
                      <td className="px-5 py-3 font-medium">{row.provider}</td>
                      <td
                        title={row.model}
                        className="max-w-[220px] truncate px-4 py-3 font-mono"
                      >
                        {row.model}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(row.span_count)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            row.error_count > 0
                              ? "text-red-500"
                              : "text-zinc-500 dark:text-zinc-400"
                          }
                        >
                          {formatNumber(row.error_count)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(row.input_tokens)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(row.output_tokens)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {row.avg_duration_s.toFixed(2)}s
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {formatUsd(row.total_cost_usd)}
                      </td>
                    </tr>
                  ))}
                  {(!llm || llm.by_model.length === 0) && (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-5 py-8 text-center text-xs text-zinc-600 dark:text-zinc-400"
                      >
                        No LLM spans recorded in this window.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 className="text-sm font-medium">Recent LLM Spans</h2>
          <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
            Correlated with parent HTTP routes via <code>request_id</code>
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-[11px] text-zinc-600 uppercase dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3 font-medium">Time</th>
                <th className="px-4 py-3 font-medium">Model</th>
                <th className="px-4 py-3 font-medium">Parent Route</th>
                <th className="px-4 py-3 text-right font-medium">
                  Tokens (In / Out)
                </th>
                <th className="px-4 py-3 text-right font-medium">Duration</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-5 py-3 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {showInitialSkeleton ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="px-5 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : (
                <>
                  {(llm?.recent_spans ?? []).map((span) => {
                    const modelLabel = `${span.gen_ai_provider_name}/${span.gen_ai_request_model}`;
                    const routeLabel = span.route || span.request_id || "—";
                    return (
                      <tr
                        key={span.id}
                        className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                      >
                        <td className="px-5 py-3 font-mono whitespace-nowrap tabular-nums text-zinc-600 dark:text-zinc-400">
                          {formatDateTime(span.timestamp)}
                        </td>
                        <td
                          title={modelLabel}
                          className="max-w-[220px] truncate px-4 py-3 font-mono"
                        >
                          <span className="text-zinc-500 dark:text-zinc-400">
                            {span.gen_ai_provider_name}/
                          </span>
                          {span.gen_ai_request_model}
                        </td>
                        <td
                          title={routeLabel}
                          className="max-w-[220px] truncate px-4 py-3 font-mono"
                        >
                          {routeLabel}
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap tabular-nums">
                          {formatNumber(span.gen_ai_usage_input_tokens)} /{" "}
                          {formatNumber(span.gen_ai_usage_output_tokens)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono whitespace-nowrap tabular-nums">
                          {span.gen_ai_client_operation_duration.toFixed(2)}s
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              span.status === "ok"
                                ? "bg-emerald-500/10 text-emerald-500"
                                : "bg-red-500/10 text-red-500"
                            }`}
                          >
                            {span.status}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-mono whitespace-nowrap tabular-nums">
                          {formatUsd(span.estimated_cost_usd)}
                        </td>
                      </tr>
                    );
                  })}
                  {(!llm || llm.recent_spans.length === 0) && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-8 text-center text-xs text-zinc-600 dark:text-zinc-400"
                      >
                        No recent spans to display.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
