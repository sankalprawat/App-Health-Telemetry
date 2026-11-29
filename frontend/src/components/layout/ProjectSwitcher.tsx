"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronsUpDown, GitBranch, Plus, Rocket } from "lucide-react";
import type { Project } from "@/services/types";

interface ProjectSwitcherProps {
  projects: Project[];
  selectedProjectId: string;
  selectedProject: Project | null;
  seedingDemo: boolean;
  onSelectProject: (projectId: string) => void;
  onOpenCreateDrawer: () => void;
  onSeedDemo: () => void;
}

export function ProjectSwitcher({
  projects,
  selectedProjectId,
  selectedProject,
  seedingDemo,
  onSelectProject,
  onOpenCreateDrawer,
  onSeedDemo,
}: ProjectSwitcherProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative mb-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Switch project"
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border-strong bg-bg-subtle px-2.5 py-1.5 text-left transition-colors duration-150 hover:border-accent-primary/50"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-medium text-text-primary">
              {selectedProject ? selectedProject.name : "Select project"}
            </span>
            {selectedProject?.is_demo && (
              <span className="shrink-0 rounded bg-[var(--status-good-bg)] px-1 py-0.2 font-mono text-[9px] font-semibold uppercase text-[var(--status-good-text)]">
                Demo
              </span>
            )}
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate font-mono text-[10px] text-text-secondary">
            <GitBranch className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">
              {selectedProject
                ? selectedProject.github_branch
                : `${projects.length} project(s)`}
            </span>
          </p>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-text-muted" />
      </button>

      {open && (
        <div
          style={{ backgroundColor: "var(--bg-surface)" }}
          className="absolute right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-md border border-border-strong bg-[var(--bg-surface)] shadow-xl"
        >
          <div className="max-h-52 overflow-y-auto p-1.5">
            <p className="px-2 py-1 text-[10px] font-semibold tracking-wider text-text-muted uppercase">
              Workspaces
            </p>
            {projects.map((project) => {
              const active = project.id === selectedProjectId;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => {
                    onSelectProject(project.id);
                    setOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors duration-150 ${
                    active
                      ? "bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-text)]"
                      : "text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{project.name}</span>
                  {active && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-bright)]" />
                  )}
                </button>
              );
            })}
            {projects.length === 0 && (
              <p className="px-2.5 py-2 text-[11px] text-text-muted">
                No projects yet.
              </p>
            )}
          </div>

          <div className="space-y-1 border-t border-border-subtle p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenCreateDrawer();
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs font-medium text-text-primary transition-colors duration-150 hover:bg-bg-subtle"
            >
              <Plus className="h-3.5 w-3.5 text-accent-primary" />
              New Project
            </button>
            <button
              type="button"
              disabled={seedingDemo}
              onClick={() => {
                setOpen(false);
                onSeedDemo();
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs font-medium text-accent-primary transition-colors duration-150 hover:bg-[var(--nav-active-bg)] disabled:opacity-50"
            >
              <Rocket className="h-3.5 w-3.5" />
              {seedingDemo ? "Seeding Demo..." : "Seed Demo Project"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
