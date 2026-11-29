"use client";

import { HelpCircle } from "lucide-react";
import { CHART_COLORS } from "@/components/charts/ChartTooltip";
import { HealthDonutCard } from "@/components/charts/HealthDonutCard";
import { LatencyChart } from "@/components/charts/LatencyChart";
import { OverviewKpiStrip } from "@/components/features/overview/OverviewKpiStrip";
import { RecentCommitsPanel } from "@/components/features/overview/RecentCommitsPanel";
import { RouteBreakdownTable } from "@/components/features/overview/RouteBreakdownTable";
import { Panel } from "@/components/ui";
import { useOverviewData } from "@/hooks/useOverviewData";

export default function DashboardOverviewPage() {
  const data = useOverviewData();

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

      {/* Row 1: Asymmetric 4:8 Hero Charts */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <HealthDonutCard
            overview={data.overview}
            timeWindow={data.timeWindow}
            deployMarkers={data.deployMarkers}
            hiddenTraffic={data.hiddenTraffic}
            onToggleTrafficSeries={data.toggleTrafficSeries}
            loading={data.isInitialLoading}
            isValidating={data.isValidating}
          />
        </div>

        <Panel className="min-w-0 p-4 lg:col-span-8">
          <div className="mb-2">
            <div className="flex items-center gap-1.5">
              <h2 className="text-[13px] font-semibold tracking-tight text-text-primary">
                Latency (p50 &amp; p95) + Deploys
              </h2>
              <span
                title="Bucketed p50 and p95 HTTP latency overlaid with Git deploy commit markers"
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
                onClick={() => data.toggleLatencySeries("p50")}
                aria-pressed={!data.hiddenLatency.has("p50")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 font-mono transition ${
                  data.hiddenLatency.has("p50")
                    ? "border-border-subtle bg-transparent text-text-muted line-through opacity-50"
                    : "border-border-strong bg-bg-subtle font-medium text-text-primary"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CHART_COLORS.violet }}
                />
                LATENCY.P50
              </button>
              <button
                type="button"
                onClick={() => data.toggleLatencySeries("p95")}
                aria-pressed={!data.hiddenLatency.has("p95")}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 font-mono transition ${
                  data.hiddenLatency.has("p95")
                    ? "border-border-subtle bg-transparent text-text-muted line-through opacity-50"
                    : "border-border-strong bg-bg-subtle font-medium text-text-primary"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CHART_COLORS.amber }}
                />
                LATENCY.P95
              </button>
              <span className="inline-flex items-center gap-1.5 px-1 font-mono text-text-secondary">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: CHART_COLORS.emerald }}
                />
                Releases ({data.deployMarkers.length})
              </span>
            </div>
          </div>

          {data.isInitialLoading ? (
            <div className="h-60 w-full animate-pulse rounded bg-bg-subtle" />
          ) : (
            <LatencyChart
              data={data.overview?.timeseries ?? []}
              deployMarkers={data.deployMarkers}
              window={data.timeWindow}
              hiddenSeries={data.hiddenLatency}
            />
          )}
        </Panel>
      </div>

      {/* Row 2: Ultra-Compact 5-Column KPI Strip */}
      <OverviewKpiStrip
        overview={data.overview}
        timeWindow={data.timeWindow}
        loading={data.isInitialLoading}
      />

      {/* Row 3: Full-Width Search Bar + Dense Route Breakdown Table */}
      <RouteBreakdownTable
        routes={data.filteredRoutes}
        maxP95={data.maxP95}
        loading={data.routesLoading}
        routeSearch={data.routeSearch}
        sortKey={data.sortKey}
        sortAsc={data.sortAsc}
        onSearchChange={data.setRouteSearch}
        onSort={data.handleSort}
      />

      {/* Row 4: Recent Deploys & Git Commits */}
      <RecentCommitsPanel
        project={data.selectedProject}
        commits={data.commits}
        loading={data.commitsLoading}
        syncingGit={data.syncingGit}
        syncNotice={data.syncNotice}
        onSyncGitNow={() => void data.handleSyncGitNow()}
      />
    </div>
  );
}
