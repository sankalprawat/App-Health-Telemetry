"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  GitBranch,
  KeyRound,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import {
  AiConfigRead,
  api,
  API_BASE_URL,
  ApiKeyCreated,
  ApiKeyItem,
  isAbortError,
  ProviderPreset,
} from "@/lib/api";

const PRESET_DEFAULT_MODELS: Record<ProviderPreset, string> = {
  openai: "gpt-4o-mini",
  anthropic: "claude-3-5-sonnet-latest",
  gemini: "gemini-2.5-flash",
  custom: "meta-llama/llama-3.3-70b-instruct",
};

const TS_SNIPPET = `import { TelemetryClient, withTelemetry, traceLlmCall } from "@apphealthtele/sdk";

const telemetry = new TelemetryClient({
  apiKey: process.env.APPHEALTHTELE_API_KEY!,
  endpoint: "${API_BASE_URL}",
});

export const POST = withTelemetry(telemetry, "/api/chat", async (req) => {
  const result = await traceLlmCall(
    telemetry,
    { provider: "openai", model: "gpt-4o-mini" },
    () => callOpenAI(req)
  );
  return Response.json(result);
});`;

const PY_SNIPPET = `from fastapi import FastAPI
from apphealthtele_sdk import AppHealthMiddleware, TelemetryClient, trace_llm_call

telemetry = TelemetryClient(api_key="aht_live_...", endpoint="${API_BASE_URL}")
app = FastAPI()
app.add_middleware(AppHealthMiddleware, client=telemetry)

@app.post("/chat")
async def chat():
    with trace_llm_call(telemetry, provider="openai", model="gpt-4o-mini") as span:
        resp = await call_llm()
        span.record_response(resp)
    return {"ok": True}`;

export default function ProjectSettingsPage() {
  const {
    selectedProject,
    selectedProjectId,
    updateProjectInState,
    deleteProject,
  } = useDashboard();

  const [projectName, setProjectName] = useState("");
  const [githubRepo, setGithubRepo] = useState("");
  const [githubBranch, setGithubBranch] = useState("main");
  const [githubPat, setGithubPat] = useState("");
  const [savingProject, setSavingProject] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [loadingResources, setLoadingResources] = useState(true);
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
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
  const [copiedSnippet, setCopiedSnippet] = useState<"ts" | "py" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [aiConfig, setAiConfig] = useState<AiConfigRead | null>(null);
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
  const snippetCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  useEffect(() => {
    return () => {
      if (keyCopyTimerRef.current) clearTimeout(keyCopyTimerRef.current);
      if (snippetCopyTimerRef.current)
        clearTimeout(snippetCopyTimerRef.current);
    };
  }, []);

  const loadKeys = useCallback(async () => {
    if (!selectedProjectId) return;
    const keys = await api.listApiKeys(selectedProjectId);
    setApiKeys(keys);
  }, [selectedProjectId]);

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
    if (!selectedProjectId) return;
    const controller = new AbortController();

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
    setLoadingResources(true);

    async function loadProjectResources() {
      try {
        const [keys, cfg] = await Promise.all([
          api.listApiKeys(selectedProjectId, { signal: controller.signal }),
          api.getAiConfig(selectedProjectId, { signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setApiKeys(keys);
        setAiConfig(cfg);
        if (cfg.configured && cfg.provider_preset) {
          setAiPreset(cfg.provider_preset);
          setAiModel(
            cfg.model_name ?? PRESET_DEFAULT_MODELS[cfg.provider_preset]
          );
          setAiBaseUrl(
            cfg.provider_preset === "custom" ? cfg.base_url ?? "" : ""
          );
        } else {
          setAiPreset("openai");
          setAiModel(PRESET_DEFAULT_MODELS.openai);
          setAiBaseUrl("");
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setError(
          err instanceof Error
            ? err.message
            : "Failed to load project settings."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoadingResources(false);
        }
      }
    }

    void loadProjectResources();
    return () => {
      controller.abort();
    };
  }, [selectedProjectId]);

  async function handleSaveProject(e: FormEvent) {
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
  }

  async function handleCreateKey(e: FormEvent) {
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
      await loadKeys();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not generate API key."
      );
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleRevokeKey(keyId: string) {
    if (!selectedProjectId || revokingKeyId) return;
    setRevokingKeyId(keyId);
    setError(null);
    try {
      await api.revokeApiKey(selectedProjectId, keyId);
      setConfirmRevokeKeyId(null);
      await loadKeys();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not revoke key.");
    } finally {
      setRevokingKeyId(null);
    }
  }

  async function copyRawKey() {
    if (!newlyCreatedKey) return;
    try {
      await navigator.clipboard.writeText(newlyCreatedKey.raw_key);
      setCopiedKey(true);
      if (keyCopyTimerRef.current) clearTimeout(keyCopyTimerRef.current);
      keyCopyTimerRef.current = setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      setError("Could not copy API key to clipboard.");
    }
  }

  async function copySnippet(kind: "ts" | "py", code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedSnippet(kind);
      if (snippetCopyTimerRef.current)
        clearTimeout(snippetCopyTimerRef.current);
      snippetCopyTimerRef.current = setTimeout(
        () => setCopiedSnippet(null),
        2000
      );
    } catch {
      setError("Could not copy SDK snippet to clipboard.");
    }
  }

  async function handleSaveAiConfig(e: FormEvent) {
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
      setAiConfig(saved);
      setAiApiKey("");
      setAiMessage("BYOK credentials encrypted and saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save BYOK config."
      );
    } finally {
      setSavingAi(false);
    }
  }

  async function handleDeleteAiConfig() {
    if (!selectedProjectId || deletingAi) return;
    setDeletingAi(true);
    setError(null);
    setAiMessage(null);
    try {
      await api.deleteAiConfig(selectedProjectId);
      setConfirmDeleteAi(false);
      setAiConfig({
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
  }

  async function handleDeleteProject(e: FormEvent) {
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
      setConfirmDeleteProject(false);
      setDeleteConfirmText("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete project."
      );
    } finally {
      setDeletingProject(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-500"
        >
          {error}
        </div>
      )}

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-4 flex items-center gap-2">
          <GitBranch className="h-4 w-4 shrink-0 text-emerald-500" />
          <h2 className="text-sm font-medium">
            Project &amp; GitHub Repository
          </h2>
        </div>

        <form onSubmit={handleSaveProject} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="settings-project-name"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              Project Name
            </label>
            <input
              id="settings-project-name"
              type="text"
              required
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label
              htmlFor="settings-github-repo"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              GitHub Repo (owner/repo)
            </label>
            <input
              id="settings-github-repo"
              type="text"
              value={githubRepo}
              onChange={(e) => setGithubRepo(e.target.value)}
              placeholder="acme/web-api"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label
              htmlFor="settings-github-branch"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              Branch
            </label>
            <input
              id="settings-github-branch"
              type="text"
              value={githubBranch}
              onChange={(e) => setGithubBranch(e.target.value)}
              placeholder="main"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label
              htmlFor="settings-github-pat"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              GitHub PAT (optional, encrypted at rest)
            </label>
            <input
              id="settings-github-pat"
              type="password"
              value={githubPat}
              onChange={(e) => setGithubPat(e.target.value)}
              placeholder={
                selectedProject?.has_github_pat
                  ? "•••••••• (saved — enter new to replace)"
                  : "ghp_..."
              }
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
            <span className="text-xs text-emerald-500">
              {saveMessage ?? ""}
            </span>
            <button
              type="submit"
              disabled={savingProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {savingProject ? "Saving..." : "Save Settings"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 shrink-0 text-sky-500" />
            <h2 className="text-sm font-medium">Project API Keys</h2>
          </div>
          <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
            Stored as SHA-256 hashes · Used by push SDKs
          </span>
        </div>

        <form
          onSubmit={handleCreateKey}
          className="mb-4 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            required
            aria-label="New API key label"
            value={newKeyName}
            onChange={(e) => setNewKeyName(e.target.value)}
            placeholder="Key label (e.g. Production FastAPI)"
            className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
          />
          <button
            type="submit"
            disabled={creatingKey || !newKeyName.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          >
            <Plus className="h-3.5 w-3.5" />
            {creatingKey ? "Generating..." : "Generate Key"}
          </button>
        </form>

        {newlyCreatedKey && (
          <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4">
            <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
              Copy your API key now — it will never be displayed again:
            </p>
            <div className="mt-2 flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded bg-zinc-950/90 px-3 py-2 font-mono text-xs text-emerald-300">
                {newlyCreatedKey.raw_key}
              </code>
              <button
                type="button"
                onClick={() => void copyRawKey()}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/40 px-3 py-2 text-xs font-medium text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
              >
                {copiedKey ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        <div className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {loadingResources ? (
            Array.from({ length: 2 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3">
                <div className="h-4 w-44 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/60" />
                <div className="mt-1.5 h-3 w-28 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800/40" />
              </div>
            ))
          ) : (
            <>
              {apiKeys.map((key) => {
                const isConfirming = confirmRevokeKeyId === key.id;
                const isRevoking = revokingKeyId === key.id;
                return (
                  <div
                    key={key.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p title={key.name} className="truncate font-medium">
                        {key.name}
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-400">
                        {key.key_prefix}••••••••
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {key.revoked_at ? (
                        <span className="rounded-full bg-red-500/10 px-2.5 py-0.5 text-[11px] font-medium text-red-500">
                          Revoked
                        </span>
                      ) : isConfirming ? (
                        <>
                          <span className="text-[11px] text-red-500">
                            Revoke?
                          </span>
                          <button
                            type="button"
                            disabled={isRevoking}
                            onClick={() => void handleRevokeKey(key.id)}
                            className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {isRevoking ? "Revoking..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={isRevoking}
                            onClick={() => setConfirmRevokeKeyId(null)}
                            className="rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
                            Active
                          </span>
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeKeyId(key.id)}
                            aria-label={`Revoke API key ${key.name}`}
                            className="rounded p-1 text-zinc-500 hover:bg-red-500/10 hover:text-red-500 dark:text-zinc-400"
                            title="Revoke key"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {apiKeys.length === 0 && (
                <p className="px-4 py-4 text-center text-xs text-zinc-600 dark:text-zinc-400">
                  No API keys generated yet for this project.
                </p>
              )}
            </>
          )}
        </div>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-purple-500" />
            <h2 className="text-sm font-medium">
              Optional BYOK AI Provider (LiteLLM)
            </h2>
          </div>
          <span className="text-[11px] text-zinc-600 dark:text-zinc-400">
            {loadingResources
              ? "Loading AI configuration..."
              : aiConfig?.has_saved_key
              ? `Saved (${aiConfig.provider_preset}/${aiConfig.model_name}) · Encrypted at rest`
              : "Not configured · Core telemetry remains 100% functional"}
          </span>
        </div>

        <form
          onSubmit={handleSaveAiConfig}
          className="grid gap-4 sm:grid-cols-2"
        >
          <div>
            <label
              htmlFor="settings-ai-preset"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              Provider Preset
            </label>
            <select
              id="settings-ai-preset"
              value={aiPreset}
              onChange={(e) => {
                const preset = e.target.value as ProviderPreset;
                setAiPreset(preset);
                setAiModel(PRESET_DEFAULT_MODELS[preset]);
                if (preset !== "custom") {
                  setAiBaseUrl("");
                }
              }}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Google Gemini</option>
              <option value="custom">
                Custom OpenAI-Compatible (OpenRouter/Groq/Ollama)
              </option>
            </select>
          </div>
          <div>
            <label
              htmlFor="settings-ai-model"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              Model Name
            </label>
            <input
              id="settings-ai-model"
              type="text"
              required
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              placeholder="gpt-4o-mini"
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label
              htmlFor="settings-ai-base-url"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              Base URL{" "}
              {aiPreset === "custom" ? "(required)" : "(custom preset only)"}
            </label>
            <input
              id="settings-ai-base-url"
              type="url"
              required={aiPreset === "custom"}
              disabled={aiPreset !== "custom"}
              value={aiPreset === "custom" ? aiBaseUrl : ""}
              onChange={(e) => setAiBaseUrl(e.target.value)}
              placeholder={
                aiPreset === "custom"
                  ? "https://openrouter.ai/api/v1"
                  : "Uses official provider endpoint"
              }
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>
          <div>
            <label
              htmlFor="settings-ai-api-key"
              className="mb-1 block text-xs text-zinc-600 dark:text-zinc-400"
            >
              API Key (Fernet encrypted at rest)
            </label>
            <input
              id="settings-ai-api-key"
              type="password"
              required
              value={aiApiKey}
              onChange={(e) => setAiApiKey(e.target.value)}
              placeholder={
                aiConfig?.has_saved_key
                  ? "•••••••• (saved — enter new key to update)"
                  : "sk-..."
              }
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
            <span className="text-xs text-emerald-500">{aiMessage ?? ""}</span>
            <div className="flex flex-wrap items-center gap-2">
              {aiConfig?.has_saved_key &&
                (confirmDeleteAi ? (
                  <>
                    <span className="text-xs text-red-500">
                      Delete saved key?
                    </span>
                    <button
                      type="button"
                      disabled={deletingAi}
                      onClick={() => void handleDeleteAiConfig()}
                      className="rounded-lg bg-red-600 px-3 py-2 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                    >
                      {deletingAi ? "Removing..." : "Confirm Remove"}
                    </button>
                    <button
                      type="button"
                      disabled={deletingAi}
                      onClick={() => setConfirmDeleteAi(false)}
                      className="rounded-lg border border-zinc-200 px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAi(true)}
                    className="rounded-lg border border-red-500/30 px-3 py-2 text-xs font-medium text-red-500 hover:bg-red-500/10"
                  >
                    Remove Key
                  </button>
                ))}
              <button
                type="submit"
                disabled={savingAi}
                className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-xs font-medium text-white hover:bg-purple-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingAi ? "Encrypting..." : "Save BYOK Key"}
              </button>
            </div>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="mb-4 flex items-center gap-2">
          <Code2 className="h-4 w-4 shrink-0 text-amber-500" />
          <h2 className="text-sm font-medium">SDK Quickstart Snippets</h2>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Next.js / Express (TypeScript)
              </p>
              <button
                type="button"
                onClick={() => void copySnippet("ts", TS_SNIPPET)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {copiedSnippet === "ts" ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedSnippet === "ts" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
              {TS_SNIPPET}
            </pre>
          </div>
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                FastAPI (Python)
              </p>
              <button
                type="button"
                onClick={() => void copySnippet("py", PY_SNIPPET)}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {copiedSnippet === "py" ? (
                  <Check className="h-3 w-3 text-emerald-500" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                {copiedSnippet === "py" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-200">
              {PY_SNIPPET}
            </pre>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-red-500/30 bg-red-500/5 p-5 dark:bg-red-500/10">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
          <h2 className="text-sm font-medium text-red-600 dark:text-red-400">
            Danger Zone
          </h2>
        </div>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Permanently delete{" "}
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            {selectedProject?.name}
          </span>{" "}
          along with all HTTP telemetry, LLM spans, incidents, Git commits,
          API keys, and saved BYOK credentials. This action cannot be undone.
        </p>

        {!confirmDeleteProject ? (
          <div className="mt-4">
            <button
              type="button"
              disabled={!selectedProject}
              onClick={() => setConfirmDeleteProject(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-600/10 px-4 py-2 text-xs font-medium text-red-600 transition hover:bg-red-500/20 disabled:opacity-50 dark:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Project
            </button>
          </div>
        ) : (
          <form onSubmit={handleDeleteProject} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="settings-delete-confirm"
                className="mb-1.5 block text-xs text-zinc-700 dark:text-zinc-300"
              >
                Type{" "}
                <code className="rounded bg-red-500/10 px-1.5 py-0.5 font-mono text-[11px] text-red-600 dark:text-red-400">
                  {selectedProject?.name}
                </code>{" "}
                to confirm deletion:
              </label>
              <input
                id="settings-delete-confirm"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={selectedProject?.name ?? ""}
                className="w-full max-w-sm rounded-lg border border-red-500/40 bg-white px-3 py-2 text-xs outline-none focus:border-red-500 focus-visible:ring-2 focus-visible:ring-red-500/40 dark:bg-zinc-950"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={
                  deletingProject ||
                  !selectedProject ||
                  deleteConfirmText.trim() !== selectedProject.name
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-red-500 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingProject ? "Deleting..." : "Confirm Delete"}
              </button>
              <button
                type="button"
                disabled={deletingProject}
                onClick={() => {
                  setConfirmDeleteProject(false);
                  setDeleteConfirmText("");
                }}
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
