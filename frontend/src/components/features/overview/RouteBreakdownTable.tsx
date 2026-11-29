import Link from "next/link";
import {
  Activity,
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Code2,
  Search,
} from "lucide-react";
import { Badge, EmptyState, inputClassName, Panel } from "@/components/ui";
import type { RouteSortKey } from "@/hooks/useOverviewData";
import {
  formatLatency,
  formatNumber,
  formatPercent,
  formatUsd,
} from "@/lib/formatters";
import type { RouteMetricItem } from "@/services/types";

function getMethodBadgeStyle(method: string): string {
  switch (method.toUpperCase()) {
    case "GET":
      return "border-accent-primary/25 bg-[var(--nav-active-bg)] text-accent-primary";
    case "POST":
      return "border-transparent bg-[var(--status-good-bg)] text-[var(--status-good-text)]";
    case "PUT":
    case "PATCH":
      return "border-transparent bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]";
    case "DELETE":
      return "border-transparent bg-[var(--status-crit-bg)] text-[var(--status-crit-text)]";
    default:
      return "border-border-subtle bg-bg-subtle text-text-secondary";
  }
}

interface RouteBreakdownTableProps {
  routes: RouteMetricItem[];
  maxP95: number;
  loading: boolean;
  routeSearch: string;
  sortKey?: RouteSortKey;
  sortAsc?: boolean;
  onSearchChange: (val: string) => void;
  onSort: (key: RouteSortKey) => void;
}

function SortIcon({
  column,
  sortKey,
  sortAsc,
}: {
  column: RouteSortKey;
  sortKey?: RouteSortKey;
  sortAsc?: boolean;
}) {
  if (sortKey !== column) {
    return <ArrowDownUp className="h-3 w-3 opacity-50" />;
  }
  return sortAsc ? (
    <ArrowUp className="h-3 w-3 text-accent-primary" />
  ) : (
    <ArrowDown className="h-3 w-3 text-accent-primary" />
  );
}

export function RouteBreakdownTable({
  routes,
  maxP95,
  loading,
  routeSearch,
  sortKey,
  sortAsc,
  onSearchChange,
  onSort,
}: RouteBreakdownTableProps) {
  return (
    <div className="space-y-3">
      <div className="relative w-full">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-text-muted" />
        <input
          type="text"
          value={routeSearch}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label="Filter routes or method"
          placeholder="Filter routes or method..."
          className={`${inputClassName} h-9 w-full pl-9 pr-3 text-xs [box-shadow:var(--panel-shadow)]`}
        />
      </div>

      <Panel className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border-subtle bg-bg-subtle/60 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              <tr>
                <th className="px-4 py-2.5">Routes</th>
                <th className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => onSort("request_count")}
                    className={`inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-text-primary ${
                      sortKey === "request_count"
                        ? "font-bold text-accent-primary"
                        : ""
                    }`}
                  >
                    Requests
                    <SortIcon
                      column="request_count"
                      sortKey={sortKey}
                      sortAsc={sortAsc}
                    />
                  </button>
                </th>
                <th className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => onSort("error_rate_pct")}
                    className={`inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-text-primary ${
                      sortKey === "error_rate_pct"
                        ? "font-bold text-accent-primary"
                        : ""
                    }`}
                  >
                    Error %
                    <SortIcon
                      column="error_rate_pct"
                      sortKey={sortKey}
                      sortAsc={sortAsc}
                    />
                  </button>
                </th>
                <th className="px-4 py-2.5 text-right">p50</th>
                <th className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => onSort("p95_latency_ms")}
                    className={`inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-text-primary ${
                      sortKey === "p95_latency_ms"
                        ? "font-bold text-accent-primary"
                        : ""
                    }`}
                  >
                    p95
                    <SortIcon
                      column="p95_latency_ms"
                      sortKey={sortKey}
                      sortAsc={sortAsc}
                    />
                  </button>
                </th>
                <th className="px-4 py-2.5 text-right">LLM Spans</th>
                <th className="px-4 py-2.5 text-right">
                  <div className="inline-flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => onSort("llm_cost_usd")}
                      className={`inline-flex cursor-pointer items-center gap-1 uppercase transition-colors hover:text-text-primary ${
                        sortKey === "llm_cost_usd"
                          ? "font-bold text-accent-primary"
                          : ""
                      }`}
                    >
                      LLM Cost
                      <SortIcon
                        column="llm_cost_usd"
                        sortKey={sortKey}
                        sortAsc={sortAsc}
                      />
                    </button>
                    <Link
                      href="/dashboard/settings"
                      className="inline-flex items-center gap-1 rounded border border-border-strong bg-bg-surface px-1.5 py-0.5 text-[10px] font-medium normal-case tracking-normal text-text-secondary transition-colors hover:border-accent-primary/50 hover:text-accent-primary"
                    >
                      <Code2 className="h-3 w-3" />
                      SDK
                    </Link>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="px-4 py-2.5">
                      <div className="h-4 w-full animate-pulse rounded bg-bg-subtle" />
                    </td>
                  </tr>
                ))
              ) : (
                <>
                  {routes.map((item) => {
                    const p95Ratio =
                      maxP95 > 0
                        ? Math.min(100, (item.p95_latency_ms / maxP95) * 100)
                        : 0;
                    return (
                      <tr
                        key={`${item.method}-${item.route}`}
                        className="transition-colors hover:bg-bg-subtle/60"
                      >
                        <td className="px-4 py-2.5 font-mono">
                          <div className="flex items-center gap-2">
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${getMethodBadgeStyle(
                                item.method
                              )}`}
                            >
                              {item.method}
                            </span>
                            <span
                              title={item.route}
                              className="max-w-xs truncate font-medium text-accent-primary"
                            >
                              {item.route}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-primary">
                          {formatNumber(item.request_count)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          <Badge
                            variant={
                              item.error_rate_pct > 5
                                ? "red"
                                : item.error_rate_pct > 0
                                ? "amber"
                                : "emerald"
                            }
                          >
                            {formatPercent(item.error_rate_pct)}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-secondary">
                          {formatLatency(item.p50_latency_ms)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                          <div className="inline-flex items-center justify-end gap-2">
                            <div className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-bg-subtle sm:block">
                              <div
                                className="h-full rounded-full bg-[#F59E42]"
                                style={{ width: `${p95Ratio}%` }}
                              />
                            </div>
                            <span className="text-text-primary">
                              {formatLatency(item.p95_latency_ms)}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-secondary">
                          {formatNumber(item.llm_span_count)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-primary">
                          {formatUsd(item.llm_cost_usd)}
                        </td>
                      </tr>
                    );
                  })}
                  {routes.length === 0 && (
                    <tr>
                      <td colSpan={7}>
                        <EmptyState
                          icon={<Activity className="h-4 w-4" />}
                          title={
                            routeSearch
                              ? "No matching routes"
                              : "No routes recorded yet"
                          }
                          description={
                            routeSearch
                              ? "Try clearing your route filter."
                              : "Connect an SDK in Settings or open Chaos Studio to inject live traffic."
                          }
                        />
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
