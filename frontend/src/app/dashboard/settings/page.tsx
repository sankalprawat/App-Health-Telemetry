"use client";

import { AiByokTab } from "@/components/features/settings/AiByokTab";
import { ApiKeysTab } from "@/components/features/settings/ApiKeysTab";
import { GeneralGitTab } from "@/components/features/settings/GeneralGitTab";
import { SdkQuickstartTab } from "@/components/features/settings/SdkQuickstartTab";
import { SegmentedControl } from "@/components/ui";
import { SettingsTab, useProjectSettings } from "@/hooks/useProjectSettings";

const SETTINGS_TABS: ReadonlyArray<{ value: SettingsTab; label: string }> = [
  { value: "general", label: "General & GitHub" },
  { value: "keys", label: "API Keys" },
  { value: "ai", label: "AI / BYOK" },
  { value: "sdk", label: "SDK Quickstart" },
];

export default function ProjectSettingsPage() {
  const s = useProjectSettings();

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Project settings sections"
          value={s.activeTab}
          onChange={s.setActiveTab}
          options={SETTINGS_TABS}
          size="sm"
        />
      </div>

      {s.combinedError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-4 py-3 text-xs text-[var(--status-crit-text)]"
        >
          {s.combinedError}
        </div>
      )}

      {s.activeTab === "general" && (
        <GeneralGitTab
          selectedProject={s.selectedProject}
          projectName={s.projectName}
          onProjectNameChange={s.setProjectName}
          githubRepo={s.githubRepo}
          onGithubRepoChange={s.setGithubRepo}
          githubBranch={s.githubBranch}
          onGithubBranchChange={s.setGithubBranch}
          githubPat={s.githubPat}
          onGithubPatChange={s.setGithubPat}
          savingProject={s.savingProject}
          saveMessage={s.saveMessage}
          onSaveProject={(e) => void s.handleSaveProject(e)}
          confirmDeleteProject={s.confirmDeleteProject}
          onShowDeleteConfirm={s.setConfirmDeleteProject}
          deleteConfirmText={s.deleteConfirmText}
          onDeleteConfirmTextChange={s.setDeleteConfirmText}
          deletingProject={s.deletingProject}
          onDeleteProject={(e) => void s.handleDeleteProject(e)}
        />
      )}

      {s.activeTab === "keys" && (
        <ApiKeysTab
          apiKeys={s.apiKeys}
          loading={s.keysLoading}
          newKeyName={s.newKeyName}
          onNewKeyNameChange={s.setNewKeyName}
          creatingKey={s.creatingKey}
          onCreateKey={(e) => void s.handleCreateKey(e)}
          newlyCreatedKey={s.newlyCreatedKey}
          copiedKey={s.copiedKey}
          onCopyRawKey={() => void s.copyRawKey()}
          confirmRevokeKeyId={s.confirmRevokeKeyId}
          onConfirmRevokeChange={s.setConfirmRevokeKeyId}
          revokingKeyId={s.revokingKeyId}
          onRevokeKey={(id) => void s.handleRevokeKey(id)}
        />
      )}

      {s.activeTab === "ai" && (
        <AiByokTab
          aiConfig={s.aiConfig}
          loading={s.aiConfigLoading}
          aiPreset={s.aiPreset}
          onPresetChange={s.handleAiPresetChange}
          aiModel={s.aiModel}
          onModelChange={s.setAiModel}
          aiBaseUrl={s.aiBaseUrl}
          onBaseUrlChange={s.setAiBaseUrl}
          aiApiKey={s.aiApiKey}
          onApiKeyChange={s.setAiApiKey}
          savingAi={s.savingAi}
          confirmDeleteAi={s.confirmDeleteAi}
          onConfirmDeleteAiChange={s.setConfirmDeleteAi}
          deletingAi={s.deletingAi}
          aiMessage={s.aiMessage}
          onSaveAiConfig={(e) => void s.handleSaveAiConfig(e)}
          onDeleteAiConfig={() => void s.handleDeleteAiConfig()}
        />
      )}

      {s.activeTab === "sdk" && <SdkQuickstartTab />}
    </div>
  );
}
