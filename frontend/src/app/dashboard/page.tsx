"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Cpu,
  Gauge,
  GitCommitHorizontal,
  RefreshCw,
  ServerCrash,
} from "lucide-react";
import type { DeployMarker } from "@/components/charts/ChartTooltip";
import { ChaosControls } from "@/components/chaos/ChaosControls";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import {
  api,
  GitCommitRead,
  isAbortError,
  OverviewMetricsResponse,
  RouteMetricItem,
  TimeSeriesPoint,
} from "@/lib/api";
import {
  formatLatency,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUsd,
} from "@/lib/formatters";

const ChartSkeleton = () => (
  <div className="h-64 w-full animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/50" />
);

const LatencyChart = dynamic(
  () => import("@/components/charts/LatencyChart"),
  { ssr: false, loading: ChartSkeleton }
);

const TrafficErrorsChart = dynamic(
  () => import("@/components/charts/TrafficErrorsChart"),
  { ssr: false, loading: ChartSkeleton }
);

function snapCommitsToMarkers(
  commits: GitCommitRead[],
  timeseries: TimeSeriesPoint[]
): DeployMarker[] {
  if (commits.length === 0 || timeseries.length === 0) return [];

  const bucketTimes = timeseries
    .map((pt) => ({
      ts: pt.timestamp,
      ms: new Date(pt.timestamp).getTime(),
    }))
    .filter((pt) => !Number.isNaN(pt.ms))
    .sort((a, b) => a.ms - b.ms);

  if (bucketTimes.length === 0) return [];

  const stepMs =
    bucketTimes.length > 1
      ? Math.max(60_000, bucketTimes[1].ms - bucketTimes[0].ms)
      : 3_600_000;
  const minMs = bucketTimes[0].ms - stepMs;
  const maxMs = bucketTimes[bucketTimes.length - 1].ms + stepMs;

  const grouped = new Map<string, string[]>();
  for (const commit of commits) {
    const commitMs = new Date(commit.committed_at).getTime();
    if (Number.isNaN(commitMs)) continue;
    if (commitMs < minMs || commitMs > maxMs) continue;

    let nearest = bucketTimes[0];
    let bestDiff = Math.abs(bucketTimes[0].ms - commitMs);
    for (let i = 1; i < bucketTimes.length; i += 1) {
      const diff = Math.abs(bucketTimes[i].ms - commitMs);
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = bucketTimes[i];
      }
    }
    const existing = grouped.get(nearest.ts) ?? [];
    existing.push(commit.commit_sha.slice(0, 7));
    grouped.set(nearest.ts, existing);
  }

  return Array.from(grouped.entries()).map(([timestamp, shas]) => ({
    timestamp,
    label: shas.length > 1 ? `${shas[0]} +${shas.length - 1}` : shas[0],
  }));
}

export default function DashboardOverviewPage() {
  const {
    selectedProject,
    selectedProjectId,
    window: timeWindow,
    refreshTick,
  } = useDashboard();
  const [overview, setOverview] = useState<OverviewMetricsResponse | null>(null);
  const [routes, setRoutes] = useState<RouteMetricItem[]>([]);
  const [commits, setCommits] = useState<GitCommitRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingGit, setSyncingGit] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const prevProjectIdRef = useRef<string>("");
  const activeProjectIdRef = useRef(selectedProjectId);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
  }, [selectedProjectId]);

  useEffect(() => {
    if (!selectedProjectId) return;

    const projectChanged = prevProjectIdRef.current !== selectedProjectId;
    prevProjectIdRef.current = selectedProjectId;
    if (projectChanged) {
      setOverview(null);
      setRoutes([]);
      setCommits([]);
      setSyncNotice(null);
    }

    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [ov, rt, cm] = await Promise.all([
          api.getOverviewMetrics(selectedProjectId, timeWindow, {
            signal: controller.signal,
          }),
          api.getRouteMetrics(selectedProjectId, timeWindow, {
            signal: controller.signal,
          }),
          api.listGitCommits(selectedProjectId, timeWindow, {
            signal: controller.signal,
          }),
        ]);
        if (controller.signal.aborted) return;
        setOverview(ov);
        setRoutes(rt);
        setCommits(cm);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load overview metrics."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId, timeWindow, refreshTick]);

  const deployMarkers = useMemo(
    () => snapCommitsToMarkers(commits, overview?.timeseries ?? []),
    [commits, overview?.timeseries]
  );

  async function handleSyncGitNow() {
    const targetProjectId = selectedProjectId;
    const targetWindow = timeWindow;
    if (!targetProjectId) return;
    setSyncingGit(true);
    setSyncNotice(null);
    setError(null);
    try {
      const res = await api.syncGitCommits(targetProjectId);
      if (activeProjectIdRef.current !== targetProjectId) return;
      if (res.not_modified) {
        setSyncNotice("Up to date (304 Not Modified)");
        return;
      }
      setSyncNotice(`Synced ${res.synced_count} new commit(s)`);
      const freshCommits = await api.listGitCommits(
        targetProjectId,
        targetWindow
      );
      if (activeProjectIdRef.current === targetProjectId) {
        setCommits(freshCommits);
      }
    } catch (err) {
      if (activeProjectIdRef.current !== targetProjectId) return;
      setError(
        err instanceof Error ? err.message : "Failed to sync GitHub commits."
      );
    } finally {
      setSyncingGit(false);
    }
  }

  const showInitialSkeleton = loading && overview === null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <ChaosControls />

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500"
        >
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {showInitialSkeleton ? (
          Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <div className="h-3.5 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="mt-3 h-7 w-28 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="mt-2 h-3 w-20 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/70" />
            </div>
          ))
        ) : (
          <>
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Total Requests</span>
                <Activity className="h-3.5 w-3.5 text-emerald-500" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums xl:text-2xl">
                {overview ? formatNumber(overview.total_requests) : "—"}
              </p>
              <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                Window: {timeWindow}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Error Rate</span>
                <ServerCrash className="h-3.5 w-3.5 text-red-500" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums xl:text-2xl">
                {overview ? formatPercent(overview.error_rate_pct) : "—"}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                {overview
                  ? `${overview.error_4xx_count} 4xx · ${overview.error_5xx_count} 5xx`
                  : "4xx / 5xx split"}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>p50 / p95 Latency</span>
                <Gauge className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums xl:text-2xl">
                {overview
                  ? `${formatLatency(overview.p50_latency_ms)} / ${formatLatency(
                      overview.p95_latency_ms
                    )}`
                  : "—"}
              </p>
              <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                Linear-interpolated percentiles
              </p>
            </div>

            <Link
              href="/dashboard/incidents"
              className="rounded-xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700"
            >
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>Open Incidents</span>
                <AlertTriangle className="h-3.5 w-3.5 text-orange-500" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums xl:text-2xl">
                {overview ? formatNumber(overview.open_incidents_count) : "—"}
              </p>
              <p className="mt-1 text-[11px] text-zinc-600 dark:text-zinc-400">
                Deduplicated stack clusters
              </p>
            </Link>

            <Link
              href="/dashboard/llm"
              className="rounded-xl border border-zinc-200 bg-white p-4 transition hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700"
            >
              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>LLM Spend</span>
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
              </div>
              <p className="mt-2 text-xl font-semibold tracking-tight tabular-nums xl:text-2xl">
                {overview ? formatUsd(overview.total_llm_cost_usd) : "—"}
              </p>
              <p className="mt-1 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                {overview
                  ? `${formatNumber(
                      overview.total_input_tokens + overview.total_output_tokens
                    )} tokens · ${overview.total_llm_spans} spans`
                  : "OTel GenAI spans"}
              </p>
            </Link>
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="min-w-0 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium">Latency (p50 &amp; p95)</h2>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                Milliseconds across time buckets
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
              {loading && (
                <span className="text-zinc-500 dark:text-zinc-400">
                  Syncing...
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                p95
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                p50
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                Deploys
              </span>
            </div>
          </div>
          {showInitialSkeleton ? (
            <ChartSkeleton />
          ) : (
            <LatencyChart
              data={overview?.timeseries ?? []}
              deployMarkers={deployMarkers}
              window={timeWindow}
            />
          )}
        </section>

        <section className="min-w-0 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium">Traffic &amp; Errors</h2>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                Total requests alongside 4xx &amp; 5xx counts
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600 dark:text-zinc-400">
              {loading && (
                <span className="text-zinc-500 dark:text-zinc-400">
                  Syncing...
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-emerald-500/60" />
                Req
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-amber-500" />
                4xx
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                5xx
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-sky-400" />
                Deploys
              </span>
            </div>
          </div>
          {showInitialSkeleton ? (
            <ChartSkeleton />
          ) : (
            <TrafficErrorsChart
              data={overview?.timeseries ?? []}
              deployMarkers={deployMarkers}
              window={timeWindow}
            />
          )}
        </section>
      </div>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div>
            <h2 className="text-sm font-medium">Route Breakdown</h2>
            <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
              Latency, error rate, and correlated LLM spend per endpoint
            </p>
          </div>
          <Link
            href="/dashboard/settings"
            className="text-xs font-medium text-emerald-500 hover:underline"
          >
            SDK Setup
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 text-[11px] text-zinc-600 uppercase dark:border-zinc-800 dark:text-zinc-400">
              <tr>
                <th className="px-5 py-3 font-medium">Endpoint</th>
                <th className="px-4 py-3 text-right font-medium">Requests</th>
                <th className="px-4 py-3 text-right font-medium">Error %</th>
                <th className="px-4 py-3 text-right font-medium">p50</th>
                <th className="px-4 py-3 text-right font-medium">p95</th>
                <th className="px-4 py-3 text-right font-medium">LLM Spans</th>
                <th className="px-5 py-3 text-right font-medium">LLM Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {showInitialSkeleton ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7} className="px-5 py-3">
                      <div className="h-4 w-full animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/60" />
                    </td>
                  </tr>
                ))
              ) : (
                <>
                  {routes.map((item) => (
                    <tr
                      key={`${item.method}-${item.route}`}
                      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                    >
                      <td className="px-5 py-3 font-mono">
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 whitespace-nowrap rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                            {item.method}
                          </span>
                          <span
                            title={item.route}
                            className="max-w-xs truncate"
                          >
                            {item.route}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(item.request_count)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span
                          className={
                            item.error_rate_pct > 5
                              ? "text-red-500"
                              : item.error_rate_pct > 0
                              ? "text-amber-500"
                              : "text-emerald-500"
                          }
                        >
                          {formatPercent(item.error_rate_pct)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatLatency(item.p50_latency_ms)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatLatency(item.p95_latency_ms)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatNumber(item.llm_span_count)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums">
                        {formatUsd(item.llm_cost_usd)}
                      </td>
                    </tr>
                  ))}
                  {routes.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-5 py-8 text-center text-xs text-zinc-600 dark:text-zinc-400"
                      >
                        No routes recorded in this window. Connect an SDK in
                        Settings or send a batch to <code>/api/v1/ingest</code>.
                      </td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2">
            <GitCommitHorizontal className="h-4 w-4 shrink-0 text-sky-500" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium">
                Recent Deploys &amp; Git Commits
              </h2>
              <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-400">
                Conditional ETag polling (5m active) ·{" "}
                {selectedProject?.github_repo
                  ? `${selectedProject.github_repo}@${selectedProject.github_branch}`
                  : "Configure repo in Settings"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {syncNotice && (
              <span className="text-xs text-sky-500">{syncNotice}</span>
            )}
            <button
              type="button"
              onClick={() => void handleSyncGitNow()}
              disabled={syncingGit || !selectedProject?.github_repo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncingGit ? "animate-spin" : ""}`}
              />
              {syncingGit ? "Syncing..." : "Sync Now"}
            </button>
          </div>
        </div>

        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {showInitialSkeleton ? (
            Array.from({ length: 2 }).map((_, idx) => (
              <div key={idx} className="px-5 py-3">
                <div className="h-4 w-2/3 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/60" />
                <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/40" />
              </div>
            ))
          ) : (
            <>
              {commits.map((commit) => (
                <div
                  key={commit.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 rounded bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-500">
                        {commit.commit_sha.slice(0, 7)}
                      </span>
                      <span className="truncate font-medium">
                        {commit.message.split("\n")[0]}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-zinc-600 dark:text-zinc-400">
                      {commit.author_name} ·{" "}
                      {commit.files_changed
                        ? `${commit.files_changed.length} file(s) changed`
                        : "Metadata synced"}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                    {formatRelativeTime(commit.committed_at)}
                  </span>
                </div>
              ))}
              {commits.length === 0 && (
                <p className="px-5 py-6 text-center text-xs text-zinc-600 dark:text-zinc-400">
                  No Git commits synced in this window.{" "}
                  {selectedProject?.github_repo
                    ? "Click Sync Now to fetch latest commits."
                    : "Set a GitHub repository in Settings to plot deploy markers."}
                </p>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
