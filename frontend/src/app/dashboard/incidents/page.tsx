"use client";

import { Search } from "lucide-react";
import { IncidentDetailPanel } from "@/components/features/incidents/IncidentDetailPanel";
import { IncidentList } from "@/components/features/incidents/IncidentList";
import { Badge, inputClassName, SegmentedControl } from "@/components/ui";
import { useIncidentsData } from "@/hooks/useIncidentsData";
import type { IncidentStatus } from "@/services/types";

const STATUS_FILTERS: ReadonlyArray<{
  label: string;
  value: IncidentStatus | "all";
}> = [
  { label: "All", value: "all" },
  { label: "Open", value: "open" },
  { label: "Resolved", value: "resolved" },
  { label: "Ignored", value: "ignored" },
];

export default function IncidentsPage() {
  const data = useIncidentsData();

  return (
    <div className="mx-auto max-w-[1360px] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold tracking-tight text-text-primary">
            Clustered Incidents
          </h2>
          <Badge variant="neutral">
            <span className="font-mono tabular-nums">
              {data.filteredIncidents.length}
            </span>
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-48 sm:w-56">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-text-muted" />
            <input
              type="text"
              value={data.searchQuery}
              onChange={(e) => data.setSearchQuery(e.target.value)}
              aria-label="Filter incidents"
              placeholder="Search error or route..."
              className={`${inputClassName} h-7.5 py-1 pl-8 text-[11px]`}
            />
          </div>

          <SegmentedControl
            ariaLabel="Filter incidents by status"
            value={data.filter}
            onChange={data.setFilter}
            options={STATUS_FILTERS}
            size="xs"
          />
        </div>
      </div>

      {data.listError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-4 py-3 text-xs text-[var(--status-crit-text)]"
        >
          {data.listError}
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-12">
        <IncidentList
          incidents={data.filteredIncidents}
          activeIncidentId={data.activeIncidentId}
          loading={data.showListSkeleton}
          hasSearch={Boolean(data.searchQuery)}
          onSelect={data.setSelectedId}
          onPrefetch={data.prefetchIncident}
        />

        <IncidentDetailPanel
          detail={data.detail}
          loading={data.showDetailSkeleton}
          validating={data.detailValidating}
          error={data.detailError}
          updatingStatus={data.updatingStatus}
          onStatusChange={(status) => void data.handleStatusChange(status)}
        />
      </div>
    </div>
  );
}
