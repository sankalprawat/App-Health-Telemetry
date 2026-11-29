"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { PRESET_DEFAULT_MODELS } from "@/config/constants";
import { queryKeys } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { api } from "@/services/api";
import { invalidateCache, useCachedQuery } from "@/services/swrCache";
import type {
  AiConfigRead,
  ApiKeyCreated,
  ApiKeyItem,
  ProviderPreset,
} from "@/services/types";

export type SettingsTab = "general" | "keys" | "ai" | "sdk";

export function useProjectSettings() {
  const {
    selectedProject,
    selectedProjectId,
    refreshTick,
    updateProjectInState,
    deleteProject,
  } = useDashboard();

  const [activeTab, setActiveTab] = useState<SettingsTab>("general");

  const [projectName, setProjectName] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [githubBranch, setGithubBranch] = useState("main");
  const [githubPat, setGithubPat] = useState("");
  const [savingProject, setSavingProject] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [newKeyName, setNewKeyName] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [confirmRevokeKeyId, setConfirmRevokeKeyId] = useState<string | null>(
    null
  );
  const [revokingKeyId, setRevokingKeyId] = useState<string | null>(null);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<ApiKeyCreated | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [aiPreset, setAiPreset] = useState<ProviderPreset>("openai");
  const [aiModel, setAiModel] = useState("gpt-4o-mini");
  const [aiBaseUrl, setAiBaseUrl] = useState("");
  const [aiApiKey, setAiApiKey] = useState("");
  const [savingAi, setSavingAi] = useState(false);
  const [confirmDeleteAi, setConfirmDeleteAi] = useState(false);
  const [deletingAi, setDeletingAi] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);

  const [confirmDeleteProject, setConfirmDeleteProject] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingProject, setDeletingProject] = useState(false);

  const keyCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (keyCopyTimerRef.current) clearTimeout(keyCopyTimerRef.current);
    };
  }, []);

  const keysQuery = useCachedQuery<ApiKeyItem[]>(
    selectedProjectId ? queryKeys.apiKeys(selectedProjectId) : null,
    useCallback(
      (signal) => api.listApiKeys(selectedProjectId, { signal }),
      [selectedProjectId]
    ),
    { refreshTick }
  );

  const aiConfigQuery = useCachedQuery<AiConfigRead>(
    selectedProjectId ? queryKeys.aiConfig(selectedProjectId) : null,
    useCallback(
      (signal) => api.getAiConfig(selectedProjectId, { signal }),
      [selectedProjectId]
    ),
    { refreshTick }
  );

  const apiKeys = keysQuery.data ?? [];
  const aiConfig = aiConfigQuery.data ?? null;

  useEffect(() => {
    if (!selectedProject) return;
    setProjectName(selectedProject.name);
    setGithubRepo(selectedProject.github_repo ?? "");
    setGithubBranch(selectedProject.github_branch);
  }, [
    selectedProject?.id,
    selectedProject?.name,
    selectedProject?.github_repo,
    selectedProject?.github_branch,
  ]);

  useEffect(() => {
    setGithubPat("");
    setNewlyCreatedKey(null);
    setConfirmRevokeKeyId(null);
    setConfirmDeleteAi(false);
    setConfirmDeleteProject(false);
    setDeleteConfirmText("");
    setSaveMessage(null);
    setAiMessage(null);
    setAiApiKey("");
    setError(null);
  }, [selectedProjectId]);

  useEffect(() => {
    if (!aiConfig) return;
    if (aiConfig.configured && aiConfig.provider_preset) {
      setAiPreset(aiConfig.provider_preset);
      setAiModel(
        aiConfig.model_name ?? PRESET_DEFAULT_MODELS[aiConfig.provider_preset]
      );
      setAiBaseUrl(
        aiConfig.provider_preset === "custom" ? aiConfig.base_url ?? "" : ""
      );
    } else {
      setAiPreset("openai");
      setAiModel(PRESET_DEFAULT_MODELS.openai);
      setAiBaseUrl("");
    }
  }, [aiConfig]);

  const handleAiPresetChange = useCallback((preset: ProviderPreset) => {
    setAiPreset(preset);
    setAiModel(PRESET_DEFAULT_MODELS[preset]);
    if (preset !== "custom") {
      setAiBaseUrl("");
    }
  }, []);

  const handleSaveProject = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!selectedProjectId) return;
      setSavingProject(true);
      setError(null);
      setSaveMessage(null);
      try {
        const updated = await api.updateProject(selectedProjectId, {
          name: projectName.trim(),
          github_repo: githubRepo.trim(),
          github_branch: githubBranch.trim() || "main",
          github_pat: githubPat.trim() || undefined,
        });
        updateProjectInState(updated);
        setGithubPat("");
        setSaveMessage("Project settings saved.");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to update project."
        );
      } finally {
        setSavingProject(false);
      }
    },
    [
      selectedProjectId,
      projectName,
      githubRepo,
      githubBranch,
      githubPat,
      updateProjectInState,
    ]
  );

  const handleCreateKey = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!selectedProjectId || !newKeyName.trim() || creatingKey) return;
      setCreatingKey(true);
      setError(null);
      try {
        const created = await api.createApiKey(
          selectedProjectId,
          newKeyName.trim()
        );
        setNewlyCreatedKey(created);
        setNewKeyName("");
        const fresh = await api.listApiKeys(selectedProjectId);
        keysQuery.mutate(fresh);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not generate API key."
        );
      } finally {
        setCreatingKey(false);
      }
    },
    [selectedProjectId, newKeyName, creatingKey, keysQuery]
  );

  const handleRevokeKey = useCallback(
    async (keyId: string) => {
      if (!selectedProjectId || revokingKeyId) return;
      setRevokingKeyId(keyId);
      setError(null);
      try {
        await api.revokeApiKey(selectedProjectId, keyId);
        setConfirmRevokeKeyId(null);
        const fresh = await api.listApiKeys(selectedProjectId);
        keysQuery.mutate(fresh);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not revoke key.");
      } finally {
        setRevokingKeyId(null);
      }
    },
    [selectedProjectId, revokingKeyId, keysQuery]
  );

  const copyRawKey = useCallback(async () => {
    if (!newlyCreatedKey) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedKey.raw_key);
      setCopiedKey(true);
      if (keyCopyTimerRef.current) clearTimeout(keyCopyTimerRef.current);
      keyCopyTimerRef.current = setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      setError("Could not copy API key to clipboard.");
    }
  }, [newlyCreatedKey]);

  const handleSaveAiConfig = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!selectedProjectId || !aiApiKey.trim()) return;
      setSavingAi(true);
      setError(null);
      setAiMessage(null);
      setConfirmDeleteAi(false);
      try {
        const saved = await api.saveAiConfig(selectedProjectId, {
          provider_preset: aiPreset,
          model_name: aiModel.trim(),
          base_url:
            aiPreset === "custom" ? aiBaseUrl.trim() || undefined : undefined,
          api_key: aiApiKey.trim(),
        });
        aiConfigQuery.mutate(saved);
        setAiApiKey("");
        setAiMessage("BYOK credentials encrypted and saved.");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to save BYOK config."
        );
      } finally {
        setSavingAi(false);
      }
    },
    [selectedProjectId, aiPreset, aiModel, aiBaseUrl, aiApiKey, aiConfigQuery]
  );

  const handleDeleteAiConfig = useCallback(async () => {
    if (!selectedProjectId || deletingAi) return;
    setDeletingAi(true);
    setError(null);
    setAiMessage(null);
    try {
      await api.deleteAiConfig(selectedProjectId);
      setConfirmDeleteAi(false);
      aiConfigQuery.mutate({
        configured: false,
        provider_preset: null,
        base_url: null,
        model_name: null,
        has_saved_key: false,
        updated_at: null,
      });
      setAiMessage("Saved BYOK credentials removed.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to remove BYOK config."
      );
    } finally {
      setDeletingAi(false);
    }
  }, [selectedProjectId, deletingAi, aiConfigQuery]);

  const handleDeleteProject = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (
        !selectedProject ||
        deletingProject ||
        deleteConfirmText.trim() !== selectedProject.name
      ) {
        return;
      }
      setDeletingProject(true);
      setError(null);
      try {
        await deleteProject(selectedProject.id);
        invalidateCache();
        setConfirmDeleteProject(false);
        setDeleteConfirmText("");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to delete project."
        );
      } finally {
        setDeletingProject(false);
      }
    },
    [selectedProject, deletingProject, deleteConfirmText, deleteProject]
  );

  return {
    selectedProject,
    activeTab,
    setActiveTab,
    projectName,
    setProjectName,
    githubRepo,
    setGithubRepo,
    githubBranch,
    setGithubBranch,
    githubPat,
    setGithubPat,
    savingProject,
    saveMessage,
    handleSaveProject,
    apiKeys,
    keysLoading: keysQuery.isLoading && apiKeys.length === 0,
    newKeyName,
    setNewKeyName,
    creatingKey,
    confirmRevokeKeyId,
    setConfirmRevokeKeyId,
    revokingKeyId,
    newlyCreatedKey,
    copiedKey,
    handleCreateKey,
    handleRevokeKey,
    copyRawKey,
    aiConfig,
    aiConfigLoading: aiConfigQuery.isLoading && !aiConfig,
    aiPreset,
    handleAiPresetChange,
    aiModel,
    setAiModel,
    aiBaseUrl,
    setAiBaseUrl,
    aiApiKey,
    setAiApiKey,
    savingAi,
    confirmDeleteAi,
    setConfirmDeleteAi,
    deletingAi,
    aiMessage,
    handleSaveAiConfig,
    handleDeleteAiConfig,
    confirmDeleteProject,
    setConfirmDeleteProject,
    deleteConfirmText,
    setDeleteConfirmText,
    deletingProject,
    handleDeleteProject,
    combinedError: error ?? keysQuery.error ?? aiConfigQuery.error,
  };
}
