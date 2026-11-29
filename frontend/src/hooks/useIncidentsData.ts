"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { queryKeys, queryPrefixes } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import {
  invalidateCache,
  prefetchQuery,
  setCachedData,
  useCachedQuery,
} from "@/services/swrCache";
import type {
  IncidentDetailResponse,
  IncidentRead,
  IncidentStatus,
} from "@/services/types";

export function useIncidentsData() {
  const { selectedProjectId, refreshTick } = useDashboard();
  const [filter, setFilter] = useState<IncidentStatus | "all">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const activeProjectIdRef = useRef(selectedProjectId);
  activeProjectIdRef.current = selectedProjectId;

  const listQuery = useCachedQuery<IncidentRead[]>(
    selectedProjectId ? queryKeys.incidents(selectedProjectId, filter) : null,
    useCallback(
      (signal) =>
        api.listIncidents(
          selectedProjectId,
          filter === "all" ? undefined : filter,
          { signal }
        ),
      [selectedProjectId, filter]
    ),
    { refreshTick }
  );

  const incidents = listQuery.data ?? [];

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return incidents;
    return incidents.filter(
      (inc) =>
        inc.error_type.toLowerCase().includes(q) ||
        inc.title.toLowerCase().includes(q) ||
        inc.route.toLowerCase().includes(q)
    );
  }, [incidents, searchQuery]);

  useEffect(() => {
    if (filteredIncidents.length === 0) {
      setSelectedId("");
      return;
    }
    setSelectedId((prev) =>
      prev && filteredIncidents.some((i) => i.id === prev)
        ? prev
        : filteredIncidents[0].id
    );
  }, [filteredIncidents]);

  const activeIncidentId =
    selectedId && filteredIncidents.some((i) => i.id === selectedId)
      ? selectedId
      : filteredIncidents[0]?.id ?? "";

  const detailQuery = useCachedQuery<IncidentDetailResponse>(
    selectedProjectId && activeIncidentId
      ? queryKeys.incidentDetail(selectedProjectId, activeIncidentId)
      : null,
    useCallback(
      (signal) =>
        api.getIncidentDetail(selectedProjectId, activeIncidentId, { signal }),
      [selectedProjectId, activeIncidentId]
    ),
    { refreshTick }
  );

  const detail = detailQuery.data ?? null;

  const prefetchIncident = useCallback(
    (incidentId: string) => {
      if (!selectedProjectId || !incidentId) return;
      prefetchQuery(queryKeys.incidentDetail(selectedProjectId, incidentId), () =>
        api.getIncidentDetail(selectedProjectId, incidentId)
      );
    },
    [selectedProjectId]
  );

  const handleStatusChange = useCallback(
    async (nextStatus: IncidentStatus) => {
      const targetProjectId = selectedProjectId;
      const targetIncidentId = activeIncidentId;
      if (!targetProjectId || !targetIncidentId || updatingStatus) return;

      setUpdatingStatus(true);
      setActionError(null);
      try {
        const updated = await api.updateIncidentStatus(
          targetProjectId,
          targetIncidentId,
          nextStatus
        );
        if (activeProjectIdRef.current !== targetProjectId) return;

        const stillMatchesFilter =
          filter === "all" || updated.status === filter;

        listQuery.mutate((prev) => {
          const current = prev ?? [];
          return stillMatchesFilter
            ? current.map((inc) => (inc.id === updated.id ? updated : inc))
            : current.filter((inc) => inc.id !== updated.id);
        });

        if (detail && detail.incident.id === updated.id) {
          setCachedData(
            queryKeys.incidentDetail(targetProjectId, updated.id),
            { ...detail, incident: updated }
          );
        }

        invalidateCache(queryPrefixes.incidents(targetProjectId));
        invalidateCache(queryPrefixes.overview(targetProjectId));
      } catch (err) {
        if (activeProjectIdRef.current !== targetProjectId) return;
        setActionError(
          err instanceof Error
            ? err.message
            : "Failed to update incident status."
        );
      } finally {
        setUpdatingStatus(false);
      }
    },
    [selectedProjectId, activeIncidentId, updatingStatus, filter, listQuery, detail]
  );

  return {
    filter,
    setFilter,
    searchQuery,
    setSearchQuery,
    filteredIncidents,
    activeIncidentId,
    setSelectedId,
    detail,
    updatingStatus,
    prefetchIncident,
    handleStatusChange,
    showListSkeleton: listQuery.isLoading && incidents.length === 0,
    showDetailSkeleton:
      detailQuery.isLoading && detail === null && !detailQuery.error,
    detailValidating: detailQuery.isValidating,
    listError: actionError ?? listQuery.error,
    detailError: detailQuery.error,
  };
}
