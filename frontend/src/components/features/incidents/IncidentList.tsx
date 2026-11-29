import { AlertTriangle } from "lucide-react";
import { Badge, EmptyState, Panel } from "@/components/ui";
import { formatNumber, formatRelativeTime } from "@/lib/formatters";
import type { IncidentRead } from "@/services/types";

interface IncidentListProps {
  incidents: IncidentRead[];
  activeIncidentId: string;
  loading: boolean;
  hasSearch: boolean;
  onSelect: (id: string) => void;
  onPrefetch: (id: string) => void;
}

export function IncidentList({
  incidents,
  activeIncidentId,
  loading,
  hasSearch,
  onSelect,
  onPrefetch,
}: IncidentListProps) {
  return (
    <div className="space-y-2 lg:col-span-5 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto lg:pr-1">
      {loading ? (
        Array.from({ length: 4 }).map((_, idx) => (
          <Panel key={idx} className="p-3.5">
            <div className="flex items-center justify-between">
              <div className="h-3.5 w-32 animate-pulse rounded bg-bg-subtle" />
              <div className="h-4 w-12 animate-pulse rounded bg-bg-subtle" />
            </div>
            <div className="mt-2 h-3.5 w-5/6 animate-pulse rounded bg-bg-subtle" />
            <div className="mt-2.5 h-3 w-1/2 animate-pulse rounded bg-bg-subtle" />
          </Panel>
        ))
      ) : (
        <>
          {incidents.map((inc) => {
            const isSelected = inc.id === activeIncidentId;
            return (
              <button
                key={inc.id}
                type="button"
                aria-current={isSelected ? "true" : undefined}
                onMouseEnter={() => onPrefetch(inc.id)}
                onClick={() => onSelect(inc.id)}
                className={`w-full cursor-pointer rounded-md border p-3 text-left transition-colors duration-150 ${
                  isSelected
                    ? "border-l-[3px] border-[var(--accent-primary)] bg-[var(--nav-active-bg)] ring-1 ring-accent-primary/45"
                    : "border-border-subtle bg-bg-surface hover:border-border-strong"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="line-clamp-1 min-w-0 font-mono text-xs font-semibold text-text-primary">
                    {inc.error_type}
                  </span>
                  <Badge
                    variant={
                      inc.status === "open"
                        ? "red"
                        : inc.status === "resolved"
                        ? "emerald"
                        : "neutral"
                    }
                    dot
                    className="shrink-0 capitalize"
                  >
                    {inc.status}
                  </Badge>
                </div>
                <p className="mt-1 line-clamp-2 break-words text-xs text-text-secondary">
                  {inc.title}
                </p>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-text-muted">
                  <span
                    title={inc.route}
                    className="min-w-0 truncate rounded border border-border-subtle bg-bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-text-secondary"
                  >
                    {inc.route}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] tabular-nums">
                    {formatNumber(inc.occurrence_count)}x ·{" "}
                    {formatRelativeTime(inc.last_seen_at)}
                  </span>
                </div>
              </button>
            );
          })}

          {incidents.length === 0 && (
            <Panel>
              <EmptyState
                icon={<AlertTriangle className="h-4 w-4" />}
                title="No incidents found"
                description={
                  hasSearch
                    ? "No clusters match your search query."
                    : "Try changing the status filter or injecting a 503 spike in Chaos Studio."
                }
              />
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
