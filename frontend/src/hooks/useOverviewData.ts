"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { queryKeys, queryPrefixes } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import { invalidateCache, useCachedQuery } from "@/services/swrCache";
import type {
  DeployMarker,
  GitCommitRead,
  OverviewMetricsResponse,
  RouteMetricItem,
  TimeSeriesPoint,
} from "@/services/types";

export type RouteSortKey =
  | "request_count"
  | "error_rate_pct"
  | "p95_latency_ms"
  | "llm_cost_usd";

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

export function useOverviewData() {
  const {
    selectedProject,
    selectedProjectId,
    window: timeWindow,
    refreshTick,
  } = useDashboard();

  const [syncingGit, setSyncingGit] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [hiddenLatency, setHiddenLatency] = useState<Set<string>>(
    () => new Set()
  );
  const [hiddenTraffic, setHiddenTraffic] = useState<Set<string>>(
    () => new Set()
  );
  const [routeSearch, setRouteSearch] = useState("");
  const [sortKey, setSortKey] = useState<RouteSortKey>("request_count");
  const [sortAsc, setSortAsc] = useState(false);

  const activeProjectIdRef = useRef(selectedProjectId);
  activeProjectIdRef.current = selectedProjectId;

  const overviewQuery = useCachedQuery<OverviewMetricsResponse>(
    selectedProjectId ? queryKeys.overview(selectedProjectId, timeWindow) : null,
    useCallback(
      (signal) =>
        api.getOverviewMetrics(selectedProjectId, timeWindow, { signal }),
      [selectedProjectId, timeWindow]
    ),
    { refreshTick }
  );

  const routesQuery = useCachedQuery<RouteMetricItem[]>(
    selectedProjectId ? queryKeys.routes(selectedProjectId, timeWindow) : null,
    useCallback(
      (signal) =>
        api.getRouteMetrics(selectedProjectId, timeWindow, { signal }),
      [selectedProjectId, timeWindow]
    ),
    { refreshTick }
  );

  const commitsQuery = useCachedQuery<GitCommitRead[]>(
    selectedProjectId ? queryKeys.commits(selectedProjectId, timeWindow) : null,
    useCallback(
      (signal) =>
        api.listGitCommits(selectedProjectId, timeWindow, { signal }),
      [selectedProjectId, timeWindow]
    ),
    { refreshTick }
  );

  const overview = overviewQuery.data ?? null;
  const routes = routesQuery.data ?? [];
  const commits = commitsQuery.data ?? [];

  const deployMarkers = useMemo(
    () => snapCommitsToMarkers(commits, overview?.timeseries ?? []),
    [commits, overview?.timeseries]
  );

  const maxP95 = useMemo(() => {
    let max = 0;
    for (const r of routes) {
      if (r.p95_latency_ms > max) max = r.p95_latency_ms;
    }
    return max;
  }, [routes]);

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    const list = q
      ? routes.filter(
          (r) =>
            r.route.toLowerCase().includes(q) ||
            r.method.toLowerCase().includes(q)
        )
      : [...routes];

    list.sort((a, b) => {
      const diff = a[sortKey] - b[sortKey];
      return sortAsc ? diff : -diff;
    });
    return list;
  }, [routes, routeSearch, sortKey, sortAsc]);

  const toggleLatencySeries = useCallback((key: string) => {
    setHiddenLatency((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleTrafficSeries = useCallback((key: string) => {
    setHiddenTraffic((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleSort = useCallback(
    (key: RouteSortKey) => {
      if (sortKey === key) {
        setSortAsc((prev) => !prev);
      } else {
        setSortKey(key);
        setSortAsc(false);
      }
    },
    [sortKey]
  );

  const handleSyncGitNow = useCallback(async () => {
    const targetProjectId = selectedProjectId;
    const targetWindow = timeWindow;
    if (!targetProjectId) return;
    setSyncingGit(true);
    setSyncNotice(null);
    setSyncError(null);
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
        commitsQuery.mutate(freshCommits);
        invalidateCache(queryPrefixes.commits(targetProjectId));
      }
    } catch (err) {
      if (activeProjectIdRef.current !== targetProjectId) return;
      setSyncError(
        err instanceof Error ? err.message : "Failed to sync GitHub commits."
      );
    } finally {
      setSyncingGit(false);
    }
  }, [selectedProjectId, timeWindow, commitsQuery]);

  return {
    selectedProject,
    timeWindow,
    overview,
    routes,
    commits,
    deployMarkers,
    maxP95,
    filteredRoutes,
    routeSearch,
    setRouteSearch,
    sortKey,
    sortAsc,
    handleSort,
    hiddenLatency,
    toggleLatencySeries,
    hiddenTraffic,
    toggleTrafficSeries,
    syncingGit,
    syncNotice,
    handleSyncGitNow,
    isInitialLoading: overviewQuery.isLoading && overview === null,
    routesLoading: routesQuery.isLoading && routes.length === 0,
    commitsLoading: commitsQuery.isLoading && commits.length === 0,
    isValidating:
      overviewQuery.isValidating ||
      routesQuery.isValidating ||
      commitsQuery.isValidating,
    error:
      syncError ??
      overviewQuery.error ??
      routesQuery.error ??
      commitsQuery.error,
  };
}
