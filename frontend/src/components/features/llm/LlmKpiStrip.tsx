import { HelpCircle } from "lucide-react";
import { Panel } from "@/components/ui";
import { formatCompactNumber, formatNumber, formatUsd } from "@/lib/formatters";
import type { LlmMetricsResponse, TimeWindow } from "@/services/types";

interface LlmKpiStripProps {
  llm: LlmMetricsResponse | null;
  timeWindow: TimeWindow;
  loading: boolean;
}

export function LlmKpiStrip({ llm, timeWindow, loading }: LlmKpiStripProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Panel key={idx} className="p-3">
            <div className="h-3 w-24 animate-pulse rounded bg-bg-subtle" />
            <div className="mt-2 flex items-center gap-2">
              <div className="h-5 w-16 animate-pulse rounded bg-bg-subtle" />
              <div className="h-4 w-12 animate-pulse rounded bg-bg-subtle" />
            </div>
          </Panel>
        ))}
      </div>
    );
  }

  const totalTokens = llm
    ? llm.total_input_tokens + llm.total_output_tokens
    : 0;
  const outputSharePct =
    totalTokens > 0 && llm
      ? Math.round((llm.total_output_tokens / totalTokens) * 100)
      : 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Total LLM Spans</span>
          <span title="Total OpenTelemetry GenAI spans captured in the window">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {llm ? formatNumber(llm.total_spans) : "—"}
          </span>
          <span className="shrink-0 rounded bg-[var(--nav-active-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-primary">
            {timeWindow}
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            {llm ? `${llm.by_model.length} models` : "—"}
          </span>
        </div>
      </Panel>

      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Input Tokens</span>
          <span title="Prompt & context tokens sent to LLM providers">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {llm ? formatNumber(llm.total_input_tokens) : "—"}
          </span>
          <span className="shrink-0 rounded bg-[var(--nav-active-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-primary">
            prompt
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            {llm ? formatCompactNumber(totalTokens) : "—"} tot
          </span>
        </div>
      </Panel>

      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Output Tokens</span>
          <span title="Generated completion tokens returned by LLM providers">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {llm ? formatNumber(llm.total_output_tokens) : "—"}
          </span>
          <span className="shrink-0 rounded bg-[var(--status-warn-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-warn-text)]">
            {outputSharePct}%
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-text-secondary">
            output
          </span>
        </div>
      </Panel>

      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Estimated Spend</span>
          <span title="Server-side cost computed from provider & model token pricing">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {llm ? formatUsd(llm.total_cost_usd) : "—"}
          </span>
          <span className="shrink-0 rounded bg-[var(--status-good-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-good-text)]">
            USD
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            {llm && llm.total_spans > 0
              ? `${formatUsd(llm.total_cost_usd / llm.total_spans)}/sp`
              : "pricing"}
          </span>
        </div>
      </Panel>
    </div>
  );
}
