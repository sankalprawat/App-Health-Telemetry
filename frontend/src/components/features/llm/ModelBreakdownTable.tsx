import { Cpu } from "lucide-react";
import { Badge, EmptyState, Panel, PanelHeader } from "@/components/ui";
import { formatNumber, formatUsd } from "@/lib/formatters";
import type { LlmMetricsResponse } from "@/services/types";

interface ModelBreakdownTableProps {
  llm: LlmMetricsResponse | null;
  loading: boolean;
}

export function ModelBreakdownTable({ llm, loading }: ModelBreakdownTableProps) {
  return (
    <Panel className="overflow-hidden">
      <PanelHeader
        title="Provider & Model Breakdown"
        subtitle="Cost share, token volume, and average latency per model"
      />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border-subtle bg-bg-subtle/60 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
            <tr>
              <th className="px-4 py-2.5">Provider</th>
              <th className="px-4 py-2.5">Model</th>
              <th className="px-4 py-2.5 text-right">Spans</th>
              <th className="px-4 py-2.5 text-right">Errors</th>
              <th className="px-4 py-2.5 text-right">Input</th>
              <th className="px-4 py-2.5 text-right">Output</th>
              <th className="px-4 py-2.5 text-right">Avg Duration</th>
              <th className="px-4 py-2.5 text-right">Spend Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {loading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <tr key={idx}>
                  <td colSpan={8} className="px-4 py-2.5">
                    <div className="h-4 w-full animate-pulse rounded bg-bg-subtle" />
                  </td>
                </tr>
              ))
            ) : (
              <>
                {(llm?.by_model ?? []).map((row) => {
                  const sharePct =
                    llm && llm.total_cost_usd > 0
                      ? Math.min(
                          100,
                          (row.total_cost_usd / llm.total_cost_usd) * 100
                        )
                      : 0;
                  return (
                    <tr
                      key={`${row.provider}-${row.model}`}
                      className="transition-colors hover:bg-bg-subtle/60"
                    >
                      <td className="px-4 py-2.5 font-medium text-text-primary">
                        {row.provider}
                      </td>
                      <td
                        title={row.model}
                        className="max-w-[220px] truncate px-4 py-2.5 font-mono font-medium text-accent-primary"
                      >
                        {row.model}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-primary">
                        {formatNumber(row.span_count)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        {row.error_count > 0 ? (
                          <Badge variant="red">
                            {formatNumber(row.error_count)}
                          </Badge>
                        ) : (
                          <span className="text-text-muted">0</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-secondary">
                        {formatNumber(row.input_tokens)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-secondary">
                        {formatNumber(row.output_tokens)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-text-secondary">
                        {row.avg_duration_s.toFixed(2)}s
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                        <div className="inline-flex items-center justify-end gap-2.5">
                          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-bg-subtle sm:block">
                            <div
                              className="h-full rounded-full bg-accent-primary"
                              style={{ width: `${sharePct}%` }}
                            />
                          </div>
                          <span className="font-medium text-text-primary">
                            {formatUsd(row.total_cost_usd)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {(!llm || llm.by_model.length === 0) && (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        icon={<Cpu className="h-4 w-4" />}
                        title="No LLM spans in this window"
                        description="Wrap calls with traceLlmCall / trace_llm_call or trigger an LLM Token Leak in Chaos Studio."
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
