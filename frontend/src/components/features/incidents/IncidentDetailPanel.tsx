import {
  AlertTriangle,
  CheckCircle2,
  EyeOff,
  Fingerprint,
  RotateCcw,
} from "lucide-react";
import { Badge, Button, CodeBlock, EmptyState, Panel } from "@/components/ui";
import {
  formatLatency,
  formatNumber,
  formatRelativeTime,
  formatUsd,
} from "@/lib/formatters";
import type {
  IncidentDetailResponse,
  IncidentStatus,
} from "@/services/types";

interface IncidentDetailPanelProps {
  detail: IncidentDetailResponse | null;
  loading: boolean;
  validating: boolean;
  error: string | null;
  updatingStatus: boolean;
  onStatusChange: (status: IncidentStatus) => void;
}

export function IncidentDetailPanel({
  detail,
  loading,
  validating,
  error,
  updatingStatus,
  onStatusChange,
}: IncidentDetailPanelProps) {
  if (error) {
    return (
      <div className="min-w-0 lg:col-span-7">
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] p-5 text-xs text-[var(--status-crit-text)]"
        >
          {error}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-w-0 lg:col-span-7">
        <Panel className="space-y-5 p-5">
          <div className="h-5 w-3/4 animate-pulse rounded bg-bg-subtle" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-bg-subtle" />
          <div className="h-44 w-full animate-pulse rounded-lg bg-bg-subtle" />
          <div className="h-28 w-full animate-pulse rounded-lg bg-bg-subtle" />
        </Panel>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="min-w-0 lg:col-span-7">
        <Panel className="flex h-72 items-center justify-center">
          <EmptyState
            icon={<AlertTriangle className="h-4 w-4" />}
            title="Select an incident"
            description="Choose a cluster on the left to inspect its normalized stack trace and correlated HTTP/LLM samples."
          />
        </Panel>
      </div>
    );
  }

  return (
    <div className="min-w-0 lg:col-span-7">
      <Panel className="space-y-5 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-subtle pb-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  detail.incident.status === "open"
                    ? "red"
                    : detail.incident.status === "resolved"
                    ? "emerald"
                    : "neutral"
                }
                dot
                className="capitalize"
              >
                {detail.incident.status}
              </Badge>
              <span className="font-mono text-xs font-semibold text-text-secondary">
                {detail.incident.error_type}
              </span>
              {validating && (
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-primary" />
              )}
            </div>

            <h3 className="break-words text-sm font-semibold text-text-primary">
              {detail.incident.title}
            </h3>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-secondary">
              <span className="rounded border border-border-subtle bg-bg-subtle px-2 py-0.5 font-mono text-text-primary">
                {detail.incident.route}
              </span>
              <span className="font-mono tabular-nums">
                {formatNumber(detail.incident.occurrence_count)} events
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-text-muted">
                <Fingerprint className="h-3 w-3" />
                {detail.incident.fingerprint.slice(0, 12)}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {detail.incident.status !== "resolved" && (
              <Button
                variant="primary"
                size="xs"
                disabled={updatingStatus}
                onClick={() => onStatusChange("resolved")}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {updatingStatus ? "Updating..." : "Resolve"}
              </Button>
            )}
            {detail.incident.status !== "ignored" && (
              <Button
                variant="secondary"
                size="xs"
                disabled={updatingStatus}
                onClick={() => onStatusChange("ignored")}
              >
                <EyeOff className="h-3.5 w-3.5" />
                Ignore
              </Button>
            )}
            {detail.incident.status !== "open" && (
              <Button
                variant="secondary"
                size="xs"
                disabled={updatingStatus}
                onClick={() => onStatusChange("open")}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen
              </Button>
            )}
          </div>
        </div>

        {detail.incident.sample_stack_trace && (
          <div>
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              Sample Stack Trace
            </p>
            <CodeBlock
              label="stacktrace.log"
              code={detail.incident.sample_stack_trace}
              highlightStackTrace
              maxHeightClass="max-h-60"
            />
          </div>
        )}

        <div>
          <p className="mb-2 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
            Recent HTTP Samples ({detail.recent_events.length})
          </p>
          <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle text-xs">
            {detail.recent_events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-bg-subtle/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-mono">
                    <Badge variant="red">{ev.status_code}</Badge>
                    <span className="truncate font-medium text-text-primary">
                      {ev.method} {ev.route}
                    </span>
                  </div>
                  <p className="mt-1 truncate font-mono text-[10.5px] text-text-muted">
                    req_id: {ev.request_id}
                  </p>
                </div>
                <div className="shrink-0 text-right font-mono text-[11px] tabular-nums text-text-muted">
                  <div className="font-medium text-text-primary">
                    {formatLatency(ev.latency_ms)}
                  </div>
                  <div>{formatRelativeTime(ev.timestamp)}</div>
                </div>
              </div>
            ))}
            {detail.recent_events.length === 0 && (
              <p className="px-4 py-5 text-center text-xs text-text-muted">
                No recent HTTP samples retained for this incident.
              </p>
            )}
          </div>
        </div>

        {detail.linked_llm_spans.length > 0 && (
          <div>
            <p className="mb-2 text-[11px] font-semibold tracking-wider text-text-muted uppercase">
              Correlated LLM Spans ({detail.linked_llm_spans.length})
            </p>
            <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle text-xs">
              {detail.linked_llm_spans.map((span) => (
                <div
                  key={span.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-bg-subtle/60"
                >
                  <div className="min-w-0 flex-1 truncate font-mono text-text-primary">
                    {span.gen_ai_provider_name}/{span.gen_ai_request_model}
                    <span className="ml-2 text-[11px] tabular-nums text-text-secondary">
                      ({formatNumber(span.gen_ai_usage_input_tokens)} in /{" "}
                      {formatNumber(span.gen_ai_usage_output_tokens)} out)
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-medium tabular-nums text-text-primary">
                    {formatUsd(span.estimated_cost_usd)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
