"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import {
  api,
  IncidentDetailResponse,
  IncidentRead,
  IncidentStatus,
  isAbortError,
} from "@/lib/api";
import {
  formatLatency,
  formatNumber,
  formatRelativeTime,
  formatUsd,
} from "@/lib/formatters";

const STATUS_FILTERS: Array<{ label: string; value: IncidentStatus | "all" }> =
  [
    { label: "All", value: "all" },
    { label: "Open", value: "open" },
    { label: "Resolved", value: "resolved" },
    { label: "Ignored", value: "ignored" },
  ];

export default function IncidentsPage() {
  const { selectedProjectId, refreshTick } = useDashboard();
  const [filter, setFilter] = useState<IncidentStatus | "all">("all");
  const [incidents, setIncidents] = useState<IncidentRead[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<IncidentDetailResponse | null>(null);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [copiedTrace, setCopiedTrace] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  const prevProjectIdRef = useRef<string>("");
  const activeProjectIdRef = useRef(selectedProjectId);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
  }, [selectedProjectId]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedProjectId) return;

    const projectChanged = prevProjectIdRef.current !== selectedProjectId;
    prevProjectIdRef.current = selectedProjectId;
    if (projectChanged) {
      setIncidents([]);
      setSelectedId("");
      setDetail(null);
      setDetailError(null);
      setError(null);
    }

    const controller = new AbortController();

    async function load() {
      setListLoading(true);
      setError(null);
      try {
        const list = await api.listIncidents(
          selectedProjectId,
          filter === "all" ? undefined : filter,
          { signal: controller.signal }
        );
        if (controller.signal.aborted) return;
        setIncidents(list);
        setSelectedId((prev) =>
          prev && list.some((i) => i.id === prev) ? prev : list[0]?.id ?? ""
        );
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(
          err instanceof Error ? err.message : "Failed to load incidents."
        );
      } finally {
        if (!controller.signal.aborted) {
          setListLoading(false);
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId, filter, refreshTick]);

  useEffect(() => {
    if (!selectedProjectId || !selectedId) {
      setDetail(null);
      setDetailError(null);
      setDetailLoading(false);
      return;
    }

    const controller = new AbortController();

    async function loadDetail() {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const res = await api.getIncidentDetail(
          selectedProjectId,
          selectedId,
          { signal: controller.signal }
        );
        if (!controller.signal.aborted) {
          setDetail(res);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setDetail(null);
        setDetailError(
          err instanceof Error
            ? err.message
            : "Failed to load incident details."
        );
      } finally {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      }
    }

    void loadDetail();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId, selectedId, refreshTick]);

  async function handleStatusChange(nextStatus: IncidentStatus) {
    const targetProjectId = selectedProjectId;
    const targetIncidentId = selectedId;
    if (!targetProjectId || !targetIncidentId || updatingStatus) return;

    setUpdatingStatus(true);
    setError(null);
    try {
      const updated = await api.updateIncidentStatus(
        targetProjectId,
        targetIncidentId,
        nextStatus
      );
      if (activeProjectIdRef.current !== targetProjectId) return;

      const stillMatchesFilter =
        filter === "all" || updated.status === filter;

      setIncidents((prev) => {
        const nextList = stillMatchesFilter
          ? prev.map((inc) => (inc.id === updated.id ? updated : inc))
          : prev.filter((inc) => inc.id !== updated.id);

        if (!stillMatchesFilter && targetIncidentId === updated.id) {
          setSelectedId(nextList[0]?.id ?? "");
        }
        return nextList;
      });

      setDetail((prev) => {
        if (!prev || prev.incident.id !== updated.id) return prev;
        return stillMatchesFilter
          ? { ...prev, incident: updated }
          : null;
      });
    } catch (err) {
      if (activeProjectIdRef.current !== targetProjectId) return;
      setError(
        err instanceof Error
          ? err.message
          : "Failed to update incident status."
      );
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function handleCopyStackTrace(trace: string) {
    try {
      await navigator.clipboard.writeText(trace);
      setCopiedTrace(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopiedTrace(false);
      }, 2000);
    } catch {
      setError("Could not copy stack trace to clipboard.");
    }
  }

  const showListSkeleton = listLoading && incidents.length === 0;
  const showDetailSkeleton = detailLoading && detail === null && !detailError;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Clustered Incidents</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Normalized stack traces deduplicated deterministically per project
          </p>
        </div>

        <div
          role="group"
          aria-label="Filter incidents by status"
          className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              aria-pressed={filter === f.value}
              onClick={() => setFilter(f.value)}
              className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                filter === f.value
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          {showListSkeleton ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-32 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
                  <div className="h-4 w-12 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
                </div>
                <div className="mt-2.5 h-3.5 w-5/6 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/70" />
                <div className="mt-3 h-3 w-1/2 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/50" />
              </div>
            ))
          ) : (
            <>
              {incidents.map((inc) => {
                const isSelected = inc.id === selectedId;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedId(inc.id)}
                    className={`w-full rounded-xl border p-4 text-left transition ${
                      isSelected
                        ? "border-emerald-500 bg-emerald-500/5"
                        : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/60 dark:hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-1 min-w-0 text-xs font-semibold">
                        {inc.error_type}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          inc.status === "open"
                            ? "bg-red-500/10 text-red-500"
                            : inc.status === "resolved"
                            ? "bg-emerald-500/10 text-emerald-500"
                            : "bg-zinc-500/15 text-zinc-500 dark:text-zinc-400"
                        }`}
                      >
                        {inc.status}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 break-words text-xs text-zinc-600 dark:text-zinc-400">
                      {inc.title}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-zinc-600 dark:text-zinc-400">
                      <span title={inc.route} className="min-w-0 truncate font-mono">
                        {inc.route}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">
                        {formatNumber(inc.occurrence_count)}x ·{" "}
                        {formatRelativeTime(inc.last_seen_at)}
                      </span>
                    </div>
                  </button>
                );
              })}
              {incidents.length === 0 && (
                <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                  <AlertTriangle className="mx-auto mb-2 h-5 w-5 text-zinc-400" />
                  No incidents matching this filter.
                </div>
              )}
            </>
          )}
        </div>

        <div className="min-w-0 lg:col-span-7">
          {detailError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-xs text-red-500"
            >
              {detailError}
            </div>
          ) : showDetailSkeleton ? (
            <div className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="h-5 w-3/4 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/70" />
              <div className="h-40 w-full animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/60" />
              <div className="h-28 w-full animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800/50" />
            </div>
          ) : detail ? (
            <div className="space-y-5 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-4 dark:border-zinc-800">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="min-w-0 break-words text-sm font-semibold">
                      {detail.incident.title}
                    </h3>
                    {detailLoading && (
                      <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
                        Loading...
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-all font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                    Route: {detail.incident.route} · Seen{" "}
                    {formatNumber(detail.incident.occurrence_count)} times ·
                    Fingerprint {detail.incident.fingerprint.slice(0, 12)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {detail.incident.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void handleStatusChange("resolved")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {updatingStatus ? "Updating..." : "Resolve"}
                    </button>
                  )}
                  {detail.incident.status !== "ignored" && (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void handleStatusChange("ignored")}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                      Ignore
                    </button>
                  )}
                  {detail.incident.status !== "open" && (
                    <button
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => void handleStatusChange("open")}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen
                    </button>
                  )}
                </div>
              </div>

              {detail.incident.sample_stack_trace && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-medium text-zinc-600 uppercase dark:text-zinc-400">
                      Sample Stack Trace
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyStackTrace(
                          detail.incident.sample_stack_trace ?? ""
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {copiedTrace ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedTrace ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
                    {detail.incident.sample_stack_trace}
                  </pre>
                </div>
              )}

              <div>
                <p className="mb-2 text-[11px] font-medium text-zinc-600 uppercase dark:text-zinc-400">
                  Recent HTTP Samples ({detail.recent_events.length})
                </p>
                <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-xs dark:divide-zinc-800 dark:border-zinc-800">
                  {detail.recent_events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-mono">
                          <span className="font-semibold text-red-500 tabular-nums">
                            {ev.status_code}
                          </span>{" "}
                          <span className="text-zinc-600 dark:text-zinc-400">
                            {ev.method} {ev.route}
                          </span>
                        </div>
                        <p className="truncate font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                          req: {ev.request_id}
                        </p>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                        <div>{formatLatency(ev.latency_ms)}</div>
                        <div>{formatRelativeTime(ev.timestamp)}</div>
                      </div>
                    </div>
                  ))}
                  {detail.recent_events.length === 0 && (
                    <p className="px-3.5 py-4 text-center text-xs text-zinc-600 dark:text-zinc-400">
                      No recent HTTP samples retained for this incident.
                    </p>
                  )}
                </div>
              </div>

              {detail.linked_llm_spans.length > 0 && (
                <div>
                  <p className="mb-2 text-[11px] font-medium text-zinc-600 uppercase dark:text-zinc-400">
                    Correlated LLM Spans ({detail.linked_llm_spans.length})
                  </p>
                  <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-xs dark:divide-zinc-800 dark:border-zinc-800">
                    {detail.linked_llm_spans.map((span) => (
                      <div
                        key={span.id}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1 truncate font-mono">
                          {span.gen_ai_provider_name}/
                          {span.gen_ai_request_model}
                          <span className="ml-2 text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                            ({formatNumber(span.gen_ai_usage_input_tokens)} in /{" "}
                            {formatNumber(span.gen_ai_usage_output_tokens)} out)
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums">
                          {formatUsd(span.estimated_cost_usd)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-xl border border-zinc-200 bg-white px-4 text-center text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
              Select an incident to inspect stack traces and correlated spans.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
