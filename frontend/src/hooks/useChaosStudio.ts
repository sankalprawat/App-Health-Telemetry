"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import { invalidateCache } from "@/services/swrCache";
import type { ChaosInjectResponse, ChaosScenario } from "@/services/types";

export function useChaosStudio() {
  const { selectedProjectId, selectProject, refreshProjects, triggerRefresh } =
    useDashboard();
  const [activeScenario, setActiveScenario] = useState<ChaosScenario | null>(
    null
  );
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [lastResult, setLastResult] = useState<ChaosInjectResponse | null>(null);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeProjectIdRef = useRef(selectedProjectId);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
    setLastResult(null);
    setSeedNotice(null);
    setError(null);
  }, [selectedProjectId]);

  const handleInject = useCallback(
    async (scenario: ChaosScenario) => {
      const targetProjectId = selectedProjectId;
      if (!targetProjectId) return;
      setActiveScenario(scenario);
      setError(null);
      setSeedNotice(null);
      try {
        const res = await api.injectChaos(targetProjectId, scenario);
        if (activeProjectIdRef.current !== targetProjectId) return;
        setLastResult(res);
        invalidateCache();
        triggerRefresh();
      } catch (err) {
        if (activeProjectIdRef.current !== targetProjectId) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to inject chaos scenario."
        );
      } finally {
        setActiveScenario(null);
      }
    },
    [selectedProjectId, triggerRefresh]
  );

  const handleSeedDemo = useCallback(async () => {
    setSeedingDemo(true);
    setError(null);
    setSeedNotice(null);
    try {
      const res = await api.seedDemoProject();
      await refreshProjects();
      selectProject(res.project_id);
      invalidateCache();
      triggerRefresh();
      setSeedNotice(
        `Seeded ${res.project_name} (${res.http_events_seeded} HTTP, ${res.llm_spans_seeded} LLM spans).`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not seed demo project."
      );
    } finally {
      setSeedingDemo(false);
    }
  }, [refreshProjects, selectProject, triggerRefresh]);

  return {
    selectedProjectId,
    activeScenario,
    seedingDemo,
    lastResult,
    seedNotice,
    error,
    handleInject,
    handleSeedDemo,
  };
}
