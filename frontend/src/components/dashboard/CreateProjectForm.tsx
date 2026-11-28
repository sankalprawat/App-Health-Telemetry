"use client";

import { FormEvent, KeyboardEvent, useId, useState } from "react";
import { useDashboard } from "@/components/dashboard/DashboardContext";

interface CreateProjectFormProps {
  variant: "sidebar" | "onboarding";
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
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameId = useId();
  const repoId = useId();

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
      });
      setName("");
      setRepo("");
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
    if (e.key === "Escape" && variant === "sidebar" && onCancel) {
      e.stopPropagation();
      onCancel();
    }
  }

  if (variant === "sidebar") {
    return (
      <form
        onSubmit={handleSubmit}
        onKeyDown={handleKeyDown}
        className="mb-3 space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
      >
        <input
          id={nameId}
          type="text"
          required
          aria-label="New project name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Project name"
          className="w-full rounded border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-900"
        />
        <input
          id={repoId}
          type="text"
          aria-label="GitHub repository owner/repo (optional)"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
          placeholder="owner/repo (optional)"
          className="w-full rounded border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-900"
        />
        {error && (
          <p role="alert" className="text-[11px] text-red-500">
            {error}
          </p>
        )}
        <div className="flex items-center gap-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded border border-zinc-200 bg-white py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={creating}
            className="flex-1 rounded bg-emerald-600 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            {creating ? "Creating..." : "Create"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
      <input
        id={nameId}
        type="text"
        required
        aria-label="Project name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Production Checkout API"
        className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs outline-none focus:border-emerald-500 focus-visible:ring-2 focus-visible:ring-emerald-500/40 dark:border-zinc-800 dark:bg-zinc-950"
      />
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-left text-[11px] text-red-500"
        >
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={creating}
        className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
      >
        {creating ? "Creating..." : "Create Project"}
      </button>
    </form>
  );
}
