"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { PRESET_DEFAULT_MODELS } from "@/config/constants";
import { queryKeys } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import { isAbortError } from "@/services/http";
import { useCachedQuery } from "@/services/swrCache";
import type {
  AiConfigRead,
  DiagnosticResponse,
  ProviderPreset,
  SessionAiCredentials,
} from "@/services/types";

export function useDiagnostics() {
  const { selectedProjectId, window: timeWindow, refreshTick } = useDashboard();
  const [useSessionOnly, setUseSessionOnly] = useState(false);

  const [sessionPreset, setSessionPreset] = useState<ProviderPreset>("openai");
  const [sessionModel, setSessionModel] = useState("gpt-4o-mini");
  const [sessionBaseUrl, setSessionBaseUrl] = useState("");
  const [sessionKey, setSessionKey] = useState("");

  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DiagnosticResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeProjectIdRef = useRef(selectedProjectId);
  const diagAbortRef = useRef<AbortController | null>(null);

  const aiConfigQuery = useCachedQuery<AiConfigRead>(
    selectedProjectId ? queryKeys.aiConfig(selectedProjectId) : null,
    useCallback(
      (signal) => api.getAiConfig(selectedProjectId, { signal }),
      [selectedProjectId]
    ),
    { refreshTick }
  );

  const aiConfig = aiConfigQuery.data ?? null;

  useEffect(() => {
    if (aiConfig && !aiConfig.has_saved_key) {
      setUseSessionOnly(true);
    }
  }, [aiConfig]);

  useEffect(() => {
    activeProjectIdRef.current = selectedProjectId;
    if (diagAbortRef.current) {
      diagAbortRef.current.abort();
      diagAbortRef.current = null;
    }
    setRunning(false);
    setResult(null);
    setError(null);
  }, [selectedProjectId]);

  useEffect(() => {
    return () => {
      if (diagAbortRef.current) {
        diagAbortRef.current.abort();
      }
    };
  }, []);

  const handleSessionPresetChange = useCallback((preset: ProviderPreset) => {
    setSessionPreset(preset);
    setSessionModel(PRESET_DEFAULT_MODELS[preset]);
    if (preset !== "custom") {
      setSessionBaseUrl("");
    }
  }, []);

  const validateSessionCredentials = useCallback((): string | null => {
    if (!useSessionOnly) return null;
    if (!sessionModel.trim()) {
      return "Enter a model name for your session-only BYOK configuration.";
    }
    if (sessionPreset === "custom" && !sessionBaseUrl.trim()) {
      return "Enter a Base URL for custom OpenAI-compatible providers.";
    }
    if (!sessionKey.trim()) {
      return "Enter a session-only API key or switch to your saved BYOK key.";
    }
    return null;
  }, [useSessionOnly, sessionModel, sessionPreset, sessionBaseUrl, sessionKey]);

  const buildSessionPayload = useCallback(():
    | SessionAiCredentials
    | undefined => {
    if (!useSessionOnly) return undefined;
    return {
      provider_preset: sessionPreset,
      model_name: sessionModel.trim(),
      base_url:
        sessionPreset === "custom"
          ? sessionBaseUrl.trim() || undefined
          : undefined,
      api_key: sessionKey.trim(),
    };
  }, [useSessionOnly, sessionPreset, sessionModel, sessionBaseUrl, sessionKey]);

  const executeDiagnostic = useCallback(
    async (
      runner: (signal: AbortSignal) => Promise<DiagnosticResponse>,
      fallbackMessage: string
    ) => {
      const targetProjectId = selectedProjectId;
      if (!targetProjectId) return;
      setError(null);

      const validationError = validateSessionCredentials();
      if (validationError) {
        setError(validationError);
        return;
      }

      if (diagAbortRef.current) {
        diagAbortRef.current.abort();
      }
      const controller = new AbortController();
      diagAbortRef.current = controller;

      setRunning(true);
      try {
        const res = await runner(controller.signal);
        if (
          controller.signal.aborted ||
          activeProjectIdRef.current !== targetProjectId
        ) {
          return;
        }
        setResult(res);
      } catch (err) {
        if (
          controller.signal.aborted ||
          isAbortError(err) ||
          activeProjectIdRef.current !== targetProjectId
        ) {
          return;
        }
        setError(err instanceof Error ? err.message : fallbackMessage);
      } finally {
        if (
          !controller.signal.aborted &&
          activeProjectIdRef.current === targetProjectId
        ) {
          setRunning(false);
        }
      }
    },
    [selectedProjectId, validateSessionCredentials]
  );

  const handlePinpoint = useCallback(() => {
    const targetProjectId = selectedProjectId;
    if (!targetProjectId) return Promise.resolve();
    return executeDiagnostic(
      (signal) =>
        api.pinpointWeakPoints(
          targetProjectId,
          { window: timeWindow, session_ai: buildSessionPayload() },
          { signal }
        ),
      "Failed to run RAG diagnostics."
    );
  }, [selectedProjectId, timeWindow, buildSessionPayload, executeDiagnostic]);

  const runQuestionQuery = useCallback(
    (promptText: string) => {
      const targetProjectId = selectedProjectId;
      const trimmed = promptText.trim();
      if (!targetProjectId || !trimmed) return Promise.resolve();
      return executeDiagnostic(
        (signal) =>
          api.askDiagnostics(
            targetProjectId,
            {
              question: trimmed,
              window: timeWindow,
              session_ai: buildSessionPayload(),
            },
            { signal }
          ),
        "Failed to run diagnostic query."
      );
    },
    [selectedProjectId, timeWindow, buildSessionPayload, executeDiagnostic]
  );

  const handleAsk = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void runQuestionQuery(question);
    },
    [question, runQuestionQuery]
  );

  return {
    aiConfig,
    useSessionOnly,
    setUseSessionOnly,
    sessionPreset,
    handleSessionPresetChange,
    sessionModel,
    setSessionModel,
    sessionBaseUrl,
    setSessionBaseUrl,
    sessionKey,
    setSessionKey,
    question,
    setQuestion,
    running,
    result,
    error,
    handlePinpoint,
    runQuestionQuery,
    handleAsk,
  };
}
