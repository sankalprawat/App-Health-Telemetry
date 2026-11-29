import type { FormEvent } from "react";
import { AlertTriangle, GitBranch, Save, Trash2 } from "lucide-react";
import {
  Button,
  FormLabel,
  inputClassName,
  Panel,
  PanelHeader,
} from "@/components/ui";
import type { Project } from "@/services/types";

interface GeneralGitTabProps {
  selectedProject: Project | null;
  projectName: string;
  onProjectNameChange: (val: string) => void;
  githubRepo: string;
  onGithubRepoChange: (val: string) => void;
  githubBranch: string;
  onGithubBranchChange: (val: string) => void;
  githubPat: string;
  onGithubPatChange: (val: string) => void;
  savingProject: boolean;
  saveMessage: string | null;
  onSaveProject: (e: FormEvent) => void;
  confirmDeleteProject: boolean;
  onShowDeleteConfirm: (show: boolean) => void;
  deleteConfirmText: string;
  onDeleteConfirmTextChange: (val: string) => void;
  deletingProject: boolean;
  onDeleteProject: (e: FormEvent) => void;
}

export function GeneralGitTab({
  selectedProject,
  projectName,
  onProjectNameChange,
  githubRepo,
  onGithubRepoChange,
  githubBranch,
  onGithubBranchChange,
  githubPat,
  onGithubPatChange,
  savingProject,
  saveMessage,
  onSaveProject,
  confirmDeleteProject,
  onShowDeleteConfirm,
  deleteConfirmText,
  onDeleteConfirmTextChange,
  deletingProject,
  onDeleteProject,
}: GeneralGitTabProps) {
  return (
    <div className="space-y-5">
      <Panel>
        <PanelHeader
          icon={<GitBranch className="h-4 w-4 text-accent-primary" />}
          title="Project & GitHub Repository"
          subtitle="Configure workspace identity and ETag commit polling"
        />
        <form
          onSubmit={onSaveProject}
          className="grid gap-4 p-5 sm:grid-cols-2"
        >
          <div>
            <FormLabel htmlFor="settings-project-name">Project Name</FormLabel>
            <input
              id="settings-project-name"
              type="text"
              required
              value={projectName}
              onChange={(e) => onProjectNameChange(e.target.value)}
              className={inputClassName}
            />
          </div>
          <div>
            <FormLabel htmlFor="settings-github-repo">
              GitHub Repo (owner/repo)
            </FormLabel>
            <input
              id="settings-github-repo"
              type="text"
              value={githubRepo}
              onChange={(e) => onGithubRepoChange(e.target.value)}
              placeholder="acme/web-api"
              className={`${inputClassName} font-mono`}
            />
          </div>
          <div>
            <FormLabel htmlFor="settings-github-branch">Branch</FormLabel>
            <input
              id="settings-github-branch"
              type="text"
              value={githubBranch}
              onChange={(e) => onGithubBranchChange(e.target.value)}
              placeholder="main"
              className={`${inputClassName} font-mono`}
            />
          </div>
          <div>
            <FormLabel htmlFor="settings-github-pat">
              GitHub PAT (optional, encrypted at rest)
            </FormLabel>
            <input
              id="settings-github-pat"
              type="password"
              value={githubPat}
              onChange={(e) => onGithubPatChange(e.target.value)}
              placeholder={
                selectedProject?.has_github_pat
                  ? "•••••••• (saved — enter new to replace)"
                  : "ghp_..."
              }
              className={`${inputClassName} font-mono`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 sm:col-span-2">
            <span className="text-xs font-medium text-[var(--status-good-text)]">
              {saveMessage ?? ""}
            </span>
            <Button type="submit" variant="primary" disabled={savingProject}>
              <Save className="h-3.5 w-3.5" />
              {savingProject ? "Saving..." : "Save Settings"}
            </Button>
          </div>
        </form>
      </Panel>

      <Panel className="border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] p-5">
        <div className="mb-2.5 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-crit-text)]" />
          <h2 className="text-[13px] font-semibold text-[var(--status-crit-text)]">
            Danger Zone
          </h2>
        </div>
        <p className="text-xs leading-relaxed text-text-secondary">
          Permanently delete{" "}
          <span className="font-semibold text-text-primary">
            {selectedProject?.name}
          </span>{" "}
          along with all HTTP telemetry, LLM spans, incidents, Git commits, API
          keys, and saved BYOK credentials. This action cannot be undone.
        </p>

        {!confirmDeleteProject ? (
          <div className="mt-4">
            <Button
              variant="secondary"
              size="sm"
              disabled={!selectedProject}
              onClick={() => onShowDeleteConfirm(true)}
              className="border-[var(--status-crit-text)]/40 text-[var(--status-crit-text)] hover:bg-[var(--status-crit-bg)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Project
            </Button>
          </div>
        ) : (
          <form onSubmit={onDeleteProject} className="mt-4 space-y-3">
            <div>
              <label
                htmlFor="settings-delete-confirm"
                className="mb-1.5 block text-xs text-text-primary"
              >
                Type{" "}
                <code className="rounded bg-bg-surface px-1.5 py-0.5 font-mono text-[11px] text-[var(--status-crit-text)]">
                  {selectedProject?.name}
                </code>{" "}
                to confirm deletion:
              </label>
              <input
                id="settings-delete-confirm"
                type="text"
                autoComplete="off"
                value={deleteConfirmText}
                onChange={(e) => onDeleteConfirmTextChange(e.target.value)}
                placeholder={selectedProject?.name ?? ""}
                className={`${inputClassName} max-w-sm border-[var(--status-crit-text)]/50 focus:border-[var(--status-crit-text)]`}
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="submit"
                variant="danger"
                disabled={
                  deletingProject ||
                  !selectedProject ||
                  deleteConfirmText.trim() !== selectedProject.name
                }
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deletingProject ? "Deleting..." : "Confirm Delete"}
              </Button>
              <Button
                variant="secondary"
                disabled={deletingProject}
                onClick={() => {
                  onShowDeleteConfirm(false);
                  onDeleteConfirmTextChange("");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
