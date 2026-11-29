"use client";

import { FormEvent, KeyboardEvent, useId, useState } from "react";
import { Button, FormLabel, inputClassName } from "@/components/ui";
import { useDashboard } from "@/context/DashboardContext";

interface CreateProjectFormProps {
  variant: "drawer" | "onboarding";
  onSuccess?: () => void;
  onCancel?: () => void;
}

export function CreateProjectForm({
  variant,
  onSuccess,
  onCancel,
}: CreateProjectFormProps) {
  const { createProject } = useDashboard();
  const [name, setName] = useState("");
  const [repo, setRepo] = useState("");
  const [branch, setBranch] = useState("main");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const repoId = useId();
  const branchId = useId();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setCreating(true);
    setError(null);
    try {
      await createProject({
        name: trimmedName,
        github_repo: repo.trim() || undefined,
        github_branch: branch.trim() || undefined,
      });
      setName("");
      setRepo("");
      setBranch("main");
      onSuccess?.();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create project."
      );
    } finally {
      setCreating(false);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLFormElement>) {
    if (e.key === "Escape" && variant === "drawer" && onCancel) {
      e.stopPropagation();
      onCancel();
    }
  }

  if (variant === "drawer") {
    return (
      <form
        onSubmit={handleSubmit}
        onKeyDown={handleKeyDown}
        className="space-y-4"
      >
        <div>
          <FormLabel htmlFor={nameId}>Project Name</FormLabel>
          <input
            id={nameId}
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Production Checkout API"
            className={inputClassName}
          />
        </div>

        <div>
          <FormLabel htmlFor={repoId}>
            GitHub Repository{" "}
            <span className="font-normal text-text-muted">(optional)</span>
          </FormLabel>
          <input
            id={repoId}
            type="text"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
            placeholder="owner/repo"
            className={inputClassName}
          />
          <p className="mt-1 text-[11px] text-text-secondary">
            Used for conditional ETag commit polling and deploy chart markers.
          </p>
        </div>

        <div>
          <FormLabel htmlFor={branchId}>Default Branch</FormLabel>
          <input
            id={branchId}
            type="text"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="main"
            className={`${inputClassName} font-mono`}
          />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-3 py-2 text-xs text-[var(--status-crit-text)]"
          >
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          {onCancel && (
            <Button variant="secondary" size="sm" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button type="submit" variant="primary" size="sm" disabled={creating}>
            {creating ? "Creating..." : "Create Project"}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-5 space-y-3 text-left">
      <div>
        <FormLabel htmlFor={nameId}>Project Name</FormLabel>
        <input
          id={nameId}
          type="text"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Production Checkout API"
          className={inputClassName}
        />
      </div>
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-3 py-2 text-xs text-[var(--status-crit-text)]"
        >
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        size="md"
        disabled={creating}
        className="w-full"
      >
        {creating ? "Creating..." : "Create Project"}
      </Button>
    </form>
  );
}
