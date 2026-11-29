"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Flame,
  GitBranch,
  Plus,
  RefreshCw,
  Rocket,
} from "lucide-react";
import { Button } from "@/components/ui";
import { TIME_WINDOW_OPTIONS } from "@/config/constants";
import type { Project, TimeWindow } from "@/services/types";

interface TopCommandBarProps {
  pageTitle: string;
  projects: Project[];
  selectedProjectId: string;
  selectedProject: Project | null;
  timeWindow: TimeWindow;
  showWindowControl: boolean;
  refreshSpin: boolean;
  seedingDemo: boolean;
  onSelectProject: (projectId: string) => void;
  onOpenCreateDrawer: () => void;
  onSeedDemo: () => void;
  onChangeWindow: (window: TimeWindow) => void;
  onOpenChaosDrawer: () => void;
  onRefresh: () => void;
}

export function TopCommandBar({
  pageTitle,
  projects,
  selectedProjectId,
  selectedProject,
  timeWindow,
  showWindowControl,
  refreshSpin,
  seedingDemo,
  onSelectProject,
  onOpenCreateDrawer,
  onSeedDemo,
  onChangeWindow,
  onOpenChaosDrawer,
  onRefresh,
}: TopCommandBarProps) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!projectMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setProjectMenuOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [projectMenuOpen]);

  return (
    <header className="sticky top-0 z-20 shrink-0 border-b border-border-subtle bg-bg-surface/95 backdrop-blur-md">
      {/* Row 1: Page Header */}
      <div className="flex h-12 items-center justify-between gap-3 px-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-[16px] font-semibold tracking-tight text-text-primary">
            {pageTitle}
          </h1>
          {selectedProject && (
            <span className="hidden font-mono text-[11px] text-text-muted sm:inline">
              · {selectedProject.slug}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {selectedProject && (
            <button
              type="button"
              onClick={onOpenChaosDrawer}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-[#F59E42]/40 bg-[var(--status-warn-bg)] px-2.5 text-[11px] font-semibold text-[var(--status-warn-text)] transition hover:brightness-95"
            >
              <Flame className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Chaos Studio</span>
            </button>
          )}

          <Button
            variant="secondary"
            size="xs"
            onClick={onRefresh}
            title="Refresh telemetry"
            aria-label="Refresh telemetry"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshSpin ? "animate-spin" : ""}`}
            />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      </div>

      {/* Row 2: Sentry-style Joined Segmented Filter Bar */}
      {selectedProject && (
        <div className="flex flex-wrap items-center gap-2.5 border-t border-border-subtle bg-bg-canvas/90 px-4 py-2 sm:px-5">
          <div className="relative" ref={menuRef}>
            <div className="inline-flex flex-wrap items-center divide-x divide-border-subtle rounded-md border border-border-strong bg-bg-surface [box-shadow:var(--panel-shadow)]">
              <button
                type="button"
                onClick={() => setProjectMenuOpen((v) => !v)}
                aria-expanded={projectMenuOpen}
                aria-label="Select workspace or branch"
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 px-3 text-xs font-medium text-text-primary transition-colors hover:bg-bg-subtle"
              >
                <span className="max-w-[160px] truncate">
                  {selectedProject.name}
                </span>
                <span className="text-text-muted">/</span>
                <span className="font-mono text-[11px] text-text-secondary">
                  {selectedProject.github_branch}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-text-muted" />
              </button>

              {showWindowControl && (
                <div
                  role="group"
                  aria-label="Telemetry time window"
                  className="inline-flex items-center divide-x divide-border-subtle"
                >
                  {TIME_WINDOW_OPTIONS.map((opt) => {
                    const active = opt.value === timeWindow;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangeWindow(opt.value)}
                        className={`inline-flex h-8 cursor-pointer items-center px-2.5 font-mono text-[11px] transition-colors duration-150 ${
                          active
                            ? "bg-[var(--accent-primary)] font-semibold text-white"
                            : "bg-transparent font-medium text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {projectMenuOpen && (
              <div
                style={{ backgroundColor: "var(--bg-surface)" }}
                className="absolute top-full left-0 z-40 mt-1.5 w-64 overflow-hidden rounded-md border border-border-strong bg-[var(--bg-surface)] shadow-xl"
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
                          setProjectMenuOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? "bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-text)]"
                            : "text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate">
                          {project.name}
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-bright)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="space-y-1 border-t border-border-subtle p-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      onOpenCreateDrawer();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs font-medium text-text-primary transition-colors hover:bg-bg-subtle"
                  >
                    <Plus className="h-3.5 w-3.5 text-accent-primary" />
                    New Project
                  </button>
                  <button
                    type="button"
                    disabled={seedingDemo}
                    onClick={() => {
                      setProjectMenuOpen(false);
                      onSeedDemo();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs font-medium text-accent-primary transition-colors hover:bg-[var(--nav-active-bg)] disabled:opacity-50"
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {seedingDemo ? "Seeding Demo..." : "Seed Demo Project"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {selectedProject.github_repo && (
            <div className="inline-flex h-8 max-w-xs items-center gap-1.5 rounded-md border border-border-strong bg-bg-surface px-2.5 font-mono text-[11px] text-text-secondary [box-shadow:var(--panel-shadow)]">
              <GitBranch className="h-3 w-3 shrink-0 text-accent-primary" />
              <span className="truncate">
                {selectedProject.github_repo}@{selectedProject.github_branch}
              </span>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
