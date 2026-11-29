import { Search, Sparkles } from "lucide-react";
import {
  Badge,
  EmptyState,
  inputClassName,
  Panel,
  PanelHeader,
} from "@/components/ui";
import { formatDateTime, formatNumber, formatUsd } from "@/lib/formatters";
import type { LlmSpanRead } from "@/services/types";

interface RecentSpansTableProps {
  spans: LlmSpanRead[];
  loading: boolean;
  spanSearch: string;
  onSearchChange: (val: string) => void;
}

export function RecentSpansTable({
  spans,
  loading,
  spanSearch,
  onSearchChange,
}: RecentSpansTableProps) {
  return (
    <Panel className="overflow-hidden">
      <PanelHeader
        title="Recent LLM Spans"
        subtitle="Correlated with parent HTTP routes via request_id"
        actions={
          <div className="relative w-48 sm:w-64">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-text-muted" />
            <input
              type="text"
              value={spanSearch}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Filter LLM spans"
              placeholder="Filter model or route..."
              className={`${inputClassName} h-7.5 py-1 pl-8 text-[11px]`}
            />
          </div>
        }
      />

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border-subtle bg-bg-subtle/60 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5">Time</th>
              <th className="px-4 py-2.5">Model</th>
              <th className="px-4 py-2.5">Parent Route</th>
              <th className="px-4 py-2.5 text-right">Tokens (In / Out)</th>
              <th className="px-4 py-2.5 text-right">Duration</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5 text-right">Cost</th>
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
                {spans.map((span) => {
                  const modelLabel = `${span.gen_ai_provider_name}/${span.gen_ai_request_model}`;
                  const routeLabel = span.route || span.request_id || "—";
                  return (
                    <tr
                      key={span.id}
                      className="transition-colors hover:bg-bg-subtle/60"
                    >
                      <td className="px-4 py-2.5 font-mono whitespace-nowrap tabular-nums text-text-muted">
                        {formatDateTime(span.timestamp)}
                      </td>
                      <td
                        title={modelLabel}
                        className="max-w-[220px] truncate px-4 py-2.5 font-mono"
                      >
                        <span className="text-text-muted">
                          {span.gen_ai_provider_name}/
                        </span>
                        <span className="font-medium text-text-primary">
                          {span.gen_ai_request_model}
                        </span>
                      </td>
                      <td
                        title={routeLabel}
                        className="max-w-[220px] truncate px-4 py-2.5 font-mono text-accent-primary"
                      >
                        {routeLabel}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap tabular-nums text-text-primary">
                        {formatNumber(span.gen_ai_usage_input_tokens)} /{" "}
                        {formatNumber(span.gen_ai_usage_output_tokens)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap tabular-nums text-text-secondary">
                        {span.gen_ai_client_operation_duration.toFixed(2)}s
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant={span.status === "ok" ? "emerald" : "red"}
                          dot
                        >
                          {span.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono whitespace-nowrap tabular-nums font-medium text-text-primary">
                        {formatUsd(span.estimated_cost_usd)}
                      </td>
                    </tr>
                  );
                })}
                {spans.length === 0 && (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon={<Sparkles className="h-4 w-4" />}
                        title="No matching spans"
                        description={
                          spanSearch
                            ? "Try clearing your span filter."
                            : "Recent LLM spans will appear here once ingested."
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
  );
}
