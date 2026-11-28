"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
  FolderPlus,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Rocket,
  Settings,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { CreateProjectForm } from "@/components/dashboard/CreateProjectForm";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { api, TimeWindow } from "@/lib/api";

const THEME_STORAGE_KEY = "aht_theme";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/llm", label: "LLM Usage", icon: Cpu },
  { href: "/dashboard/incidents", label: "Incidents", icon: AlertTriangle },
  { href: "/dashboard/diagnostics", label: "Diagnostics", icon: Sparkles },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

const WINDOWS: TimeWindow[] = ["1h", "6h", "24h", "7d", "30d"];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    user,
    projects,
    selectedProjectId,
    selectedProject,
    window: timeWindow,
    loading,
    selectProject,
    setWindow,
    triggerRefresh,
    refreshProjects,
    logout,
  } = useDashboard();

  const [darkMode, setDarkMode] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      const isDark =
        saved === "light"
          ? false
          : saved === "dark"
          ? true
          : document.documentElement.classList.contains("dark");
      document.documentElement.classList.toggle("dark", isDark);
      setDarkMode(isDark);
    } catch {
      setDarkMode(document.documentElement.classList.contains("dark"));
    }
  }, []);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileNavOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  function toggleTheme() {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  async function handleSeedDemo() {
    setSeedingDemo(true);
    setSeedError(null);
    try {
      const res = await api.seedDemoProject();
      await refreshProjects();
      selectProject(res.project_id);
      triggerRefresh();
    } catch (err) {
      setSeedError(
        err instanceof Error ? err.message : "Could not seed demo project."
      );
    } finally {
      setSeedingDemo(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-600 dark:text-zinc-400">
        Loading workspace...
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex w-full flex-col border-b border-zinc-200 bg-white p-4 md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 md:p-5 dark:border-zinc-800 dark:bg-zinc-900/70">
        <div className="flex items-center justify-between gap-2">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
            <Activity className="h-5 w-5 shrink-0 text-emerald-500" />
            <span className="truncate text-sm font-semibold tracking-tight">
              AppHealthTele
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                darkMode ? "Switch to light theme" : "Switch to dark theme"
              }
              className="rounded-md border border-zinc-200 p-1.5 text-zinc-600 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              {darkMode ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((open) => !open)}
              aria-label="Toggle navigation"
              aria-expanded={mobileNavOpen}
              className="rounded-md border border-zinc-200 p-1.5 text-zinc-600 hover:text-zinc-900 md:hidden dark:border-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
            >
              {mobileNavOpen ? (
                <X className="h-3.5 w-3.5" />
              ) : (
                <Menu className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        <div
          className={`${
            mobileNavOpen ? "mt-5 flex flex-col" : "hidden"
          } md:mt-6 md:flex md:flex-1 md:flex-col`}
        >
          <nav aria-label="Dashboard navigation" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/dashboard"
                  ? pathname === "/dashboard"
                  : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/70"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-wider text-zinc-600 uppercase dark:text-zinc-400">
                Projects
              </span>
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                aria-label={
                  showCreateForm ? "Close new project form" : "New project"
                }
                aria-expanded={showCreateForm}
                title="New Project"
                className="rounded p-1 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              disabled={seedingDemo}
              onClick={() => void handleSeedDemo()}
              className="mb-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 transition hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400"
            >
              <Rocket className="h-3.5 w-3.5 shrink-0" />
              {seedingDemo ? "Seeding Demo..." : "Seed Demo Project"}
            </button>

            {seedError && (
              <p
                role="alert"
                className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-500"
              >
                {seedError}
              </p>
            )}

            {showCreateForm && (
              <CreateProjectForm
                variant="sidebar"
                onSuccess={() => setShowCreateForm(false)}
                onCancel={() => setShowCreateForm(false)}
              />
            )}

            <div className="max-h-48 space-y-1 overflow-y-auto">
              {projects.map((project) => {
                const isSelected = project.id === selectedProjectId;
                return (
                  <button
                    key={project.id}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => {
                      selectProject(project.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs font-medium transition ${
                      isSelected
                        ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                        : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/70"
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {project.name}
                    </span>
                    <span className="max-w-[76px] shrink-0 truncate font-mono text-[10px] opacity-70">
                      {project.github_branch}
                    </span>
                  </button>
                );
              })}
              {projects.length === 0 && (
                <p className="px-2 py-2 text-xs text-zinc-600 dark:text-zinc-400">
                  No projects yet. Click + to create one.
                </p>
              )}
            </div>
          </div>

          <div className="mt-auto pt-6">
            <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <p className="truncate text-xs font-medium">
                {user?.full_name || user?.email}
              </p>
              <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-400">
                {user?.email}
              </p>
              <button
                type="button"
                onClick={logout}
                className="mt-3 inline-flex items-center gap-1.5 text-xs text-zinc-600 hover:text-red-500 dark:text-zinc-400"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white/70 px-6 py-4 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/70">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold tracking-tight">
              {selectedProject ? selectedProject.name : "No Project Selected"}
            </h1>
            <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-400">
              {selectedProject
                ? `${selectedProject.slug} · Branch: ${selectedProject.github_branch}${
                    selectedProject.github_repo
                      ? ` · ${selectedProject.github_repo}`
                      : ""
                  }`
                : "Create a project in the sidebar to begin collecting telemetry."}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <div
              role="group"
              aria-label="Telemetry time window"
              className="inline-flex rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              {WINDOWS.map((win) => (
                <button
                  key={win}
                  type="button"
                  aria-pressed={timeWindow === win}
                  onClick={() => setWindow(win)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    timeWindow === win
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {win}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={triggerRefresh}
              title="Refresh data"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          {!selectedProject ? (
            <div className="mx-auto mt-12 max-w-md rounded-2xl border border-zinc-200 bg-white p-6 text-center dark:border-zinc-800 dark:bg-zinc-900/60">
              <FolderPlus className="mx-auto h-8 w-8 text-emerald-500" />
              <h2 className="mt-3 text-sm font-semibold">
                Create your first project
              </h2>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Projects isolate HTTP traffic, LLM spans, clustered incidents, and
                API keys.
              </p>
              <CreateProjectForm variant="onboarding" />
              <div className="my-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                or
              </div>
              {seedError && (
                <p
                  role="alert"
                  className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-left text-[11px] text-red-500"
                >
                  {seedError}
                </p>
              )}
              <button
                type="button"
                disabled={seedingDemo}
                onClick={() => void handleSeedDemo()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-medium text-emerald-600 hover:bg-emerald-500/20 disabled:opacity-50 dark:text-emerald-400"
              >
                <Rocket className="h-3.5 w-3.5" />
                {seedingDemo ? "Seeding Demo..." : "Launch One-Click Seeded Demo"}
              </button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
