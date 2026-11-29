import Link from "next/link";
import { HelpCircle } from "lucide-react";
import { Panel } from "@/components/ui";
import {
  formatCompactNumber,
  formatLatency,
  formatNumber,
  formatPercent,
  formatUsd,
} from "@/lib/formatters";
import type { OverviewMetricsResponse, TimeWindow } from "@/services/types";

interface OverviewKpiStripProps {
  overview: OverviewMetricsResponse | null;
  timeWindow: TimeWindow;
  loading: boolean;
}

const PILL_CLASSES = {
  good: "bg-[var(--status-good-bg)] text-[var(--status-good-text)]",
  warn: "bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]",
  crit: "bg-[var(--status-crit-bg)] text-[var(--status-crit-text)]",
  violet: "bg-[var(--nav-active-bg)] text-accent-primary",
  neutral: "bg-bg-subtle text-text-secondary",
} as const;

export function OverviewKpiStrip({
  overview,
  timeWindow,
  loading,
}: OverviewKpiStripProps) {
  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, idx) => (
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

  const errRate = overview?.error_rate_pct ?? 0;
  const errPill = !overview
    ? { label: "—", cls: PILL_CLASSES.neutral }
    : errRate >= 5
    ? { label: "Critical", cls: PILL_CLASSES.crit }
    : errRate > 0
    ? { label: "Meh", cls: PILL_CLASSES.warn }
    : { label: "Good", cls: PILL_CLASSES.good };

  const p95 = overview?.p95_latency_ms ?? 0;
  const latPill = !overview
    ? { label: "—", cls: PILL_CLASSES.neutral }
    : p95 >= 800
    ? { label: "Slow", cls: PILL_CLASSES.crit }
    : p95 >= 300
    ? { label: "Meh", cls: PILL_CLASSES.warn }
    : { label: "Good", cls: PILL_CLASSES.good };

  const openCount = overview?.open_incidents_count ?? 0;
  const incPill = !overview
    ? { label: "—", cls: PILL_CLASSES.neutral }
    : openCount > 0
    ? { label: "Open", cls: PILL_CLASSES.crit }
    : { label: "Good", cls: PILL_CLASSES.good };

  const totalTokens = overview
    ? overview.total_input_tokens + overview.total_output_tokens
    : 0;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Total Requests</span>
          <span title="Total HTTP events ingested during the selected time window">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {overview ? formatNumber(overview.total_requests) : "—"}
          </span>
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${PILL_CLASSES.violet}`}
          >
            {timeWindow}
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            {overview ? `${overview.timeseries.length} pts` : "—"}
          </span>
        </div>
      </Panel>

      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">Error Rate</span>
          <span title="Percentage of HTTP responses with 4xx or 5xx status codes">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {overview ? formatPercent(overview.error_rate_pct) : "—"}
          </span>
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${errPill.cls}`}
          >
            {errPill.label}
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            {overview
              ? `${overview.error_4xx_count} 4xx / ${overview.error_5xx_count} 5xx`
              : "—"}
          </span>
        </div>
      </Panel>

      <Panel className="min-w-0 p-3">
        <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
          <span className="truncate">p95 Latency</span>
          <span title="95th percentile HTTP response latency across all routes">
            <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
          </span>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
            {overview ? formatLatency(overview.p95_latency_ms) : "—"}
          </span>
          <span
            className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${latPill.cls}`}
          >
            {latPill.label}
          </span>
          <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
            p50 {overview ? formatLatency(overview.p50_latency_ms) : "—"}
          </span>
        </div>
      </Panel>

      <Link href="/dashboard/incidents" className="group block min-w-0">
        <Panel className="h-full p-3 transition-colors duration-150 group-hover:border-border-strong">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
            <span className="truncate">Open Incidents</span>
            <span title="Unresolved fingerprint-clustered error groups">
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
              {overview ? formatNumber(overview.open_incidents_count) : "—"}
            </span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${incPill.cls}`}
            >
              {incPill.label}
            </span>
            <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-text-secondary transition-colors group-hover:border-accent-primary/40 group-hover:text-accent-primary">
              clusters
            </span>
          </div>
        </Panel>
      </Link>

      <Link href="/dashboard/llm" className="group block min-w-0">
        <Panel className="h-full p-3 transition-colors duration-150 group-hover:border-border-strong">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-text-secondary">
            <span className="truncate">LLM Spend</span>
            <span title="Server-computed USD spend across OpenTelemetry GenAI spans">
              <HelpCircle className="h-3.5 w-3.5 shrink-0 text-text-muted" />
            </span>
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="truncate font-mono text-[16px] font-bold tracking-tight tabular-nums text-text-primary">
              {overview ? formatUsd(overview.total_llm_cost_usd) : "—"}
            </span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${PILL_CLASSES.violet}`}
            >
              {overview ? `${formatCompactNumber(totalTokens)} tok` : "—"}
            </span>
            <span className="ml-auto shrink-0 rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-text-secondary">
              {overview ? `${overview.total_llm_spans} sp` : "—"}
            </span>
          </div>
        </Panel>
      </Link>
    </div>
  );
}
