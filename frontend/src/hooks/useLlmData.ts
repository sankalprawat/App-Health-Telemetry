"use client";

import { useCallback, useMemo, useState } from "react";
import { queryKeys } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import { useCachedQuery } from "@/services/swrCache";
import type { LlmMetricsResponse } from "@/services/types";

export function useLlmData() {
  const { selectedProjectId, window: timeWindow, refreshTick } = useDashboard();
  const [hiddenSeries, setHiddenSeries] = useState<Set<string>>(
    () => new Set()
  );
  const [spanSearch, setSpanSearch] = useState("");

  const llmQuery = useCachedQuery<LlmMetricsResponse>(
    selectedProjectId ? queryKeys.llm(selectedProjectId, timeWindow) : null,
    useCallback(
      (signal) => api.getLlmMetrics(selectedProjectId, timeWindow, { signal }),
      [selectedProjectId, timeWindow]
    ),
    { refreshTick }
  );

  const llm = llmQuery.data ?? null;

  const filteredSpans = useMemo(() => {
    const spans = llm?.recent_spans ?? [];
    const q = spanSearch.trim().toLowerCase();
    if (!q) return spans;
    return spans.filter((s) => {
      const model =
        `${s.gen_ai_provider_name}/${s.gen_ai_request_model}`.toLowerCase();
      const route = (s.route || s.request_id || "").toLowerCase();
      return model.includes(q) || route.includes(q);
    });
  }, [llm?.recent_spans, spanSearch]);

  const toggleSeries = useCallback((key: string) => {
    setHiddenSeries((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return {
    timeWindow,
    llm,
    filteredSpans,
    hiddenSeries,
    toggleSeries,
    spanSearch,
    setSpanSearch,
    isInitialLoading: llmQuery.isLoading && llm === null,
    isValidating: llmQuery.isValidating,
    error: llmQuery.error,
  };
}
