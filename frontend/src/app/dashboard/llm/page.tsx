"use client";

import { HelpCircle } from "lucide-react";
import { CHART_COLORS } from "@/components/charts/ChartTooltip";
import { LlmSpendChart } from "@/components/charts/LlmSpendChart";
import { LlmKpiStrip } from "@/components/features/llm/LlmKpiStrip";
import { ModelBreakdownTable } from "@/components/features/llm/ModelBreakdownTable";
import { RecentSpansTable } from "@/components/features/llm/RecentSpansTable";
import { Panel } from "@/components/ui";
import { useLlmData } from "@/hooks/useLlmData";

export default function LlmUsagePage() {
  const data = useLlmData();

  return (
    <div className="mx-auto max-w-[1360px] space-y-3">
      {data.error && (
        <div
          role="alert"
          className="rounded-md border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-4 py-2.5 text-xs text-[var(--status-crit-text)]"
        >
          {data.error}
        </div>
      )}

      <Panel className="min-w-0 p-4">
        <div className="mb-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[13px] font-semibold tracking-tight text-text-primary">
              Token Burn &amp; Cost Over Time
            </h2>
            <span
              title="OpenTelemetry GenAI token consumption and estimated USD spend per bucket"
              className="text-text-muted"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </span>
            {data.isValidating && (
              <span
                title="Background sync"
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-primary"
              />
            )}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
            <button
              type="button"
              onClick={() => data.toggleSeries("llm_tokens")}
              aria-pressed={!data.hiddenSeries.has("llm_tokens")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 font-mono transition ${
                data.hiddenSeries.has("llm_tokens")
                  ? "border-border-subtle bg-transparent text-text-muted line-through opacity-50"
                  : "border-border-strong bg-bg-subtle font-medium text-text-primary"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: CHART_COLORS.violet }}
              />
              LLM.TOKENS
            </button>
            <button
              type="button"
              onClick={() => data.toggleSeries("llm_cost_usd")}
              aria-pressed={!data.hiddenSeries.has("llm_cost_usd")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 font-mono transition ${
                data.hiddenSeries.has("llm_cost_usd")
                  ? "border-border-subtle bg-transparent text-text-muted line-through opacity-50"
                  : "border-border-strong bg-bg-subtle font-medium text-text-primary"
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: CHART_COLORS.magenta }}
              />
              LLM.COST_USD
            </button>
          </div>
        </div>
        {data.isInitialLoading ? (
          <div className="h-64 w-full animate-pulse rounded bg-bg-subtle" />
        ) : (
          <LlmSpendChart
            data={data.llm?.timeseries ?? []}
            window={data.timeWindow}
            hiddenSeries={data.hiddenSeries}
          />
        )}
      </Panel>

      <LlmKpiStrip
        llm={data.llm}
        timeWindow={data.timeWindow}
        loading={data.isInitialLoading}
      />

      <ModelBreakdownTable llm={data.llm} loading={data.isInitialLoading} />

      <RecentSpansTable
        spans={data.filteredSpans}
        loading={data.isInitialLoading}
        spanSearch={data.spanSearch}
        onSearchChange={data.setSpanSearch}
      />
    </div>
  );
}
