"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Flame, FolderPlus } from "lucide-react";
import { ChaosControls } from "@/components/features/chaos/ChaosControls";
import { CreateProjectForm } from "@/components/layout/CreateProjectForm";
import { OnboardingCard } from "@/components/layout/OnboardingCard";
import { Sidebar } from "@/components/layout/Sidebar";
import { TopCommandBar } from "@/components/layout/TopCommandBar";
import { SlideDrawer } from "@/components/ui";
import { NAV_ITEMS } from "@/config/constants";
import { queryKeys } from "@/config/queryKeys";
import { useDashboard } from "@/context/DashboardContext";
import { useTheme } from "@/hooks/useTheme";
import { api } from "@/services/api";
import { invalidateCache, prefetchQuery } from "@/services/swrCache";

function getPageTitle(pathname: string): string {
  const match = NAV_ITEMS.find((item) =>
    item.href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname.startsWith(item.href)
  );
  return match?.pageTitle ?? "Overview";
}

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
  const { theme, setTheme } = useTheme();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [chaosDrawerOpen, setChaosDrawerOpen] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [refreshSpin, setRefreshSpin] = useState(false);

  const spinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileNavOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  const handleManualRefresh = useCallback(() => {
    setRefreshSpin(true);
    triggerRefresh();
    if (spinTimerRef.current) clearTimeout(spinTimerRef.current);
    spinTimerRef.current = setTimeout(() => setRefreshSpin(false), 550);
  }, [triggerRefresh]);

  const handleSeedDemo = useCallback(async () => {
    setSeedingDemo(true);
    setSeedError(null);
    try {
      const res = await api.seedDemoProject();
      await refreshProjects();
      selectProject(res.project_id);
      invalidateCache();
      triggerRefresh();
    } catch (err) {
      setSeedError(
        err instanceof Error ? err.message : "Could not seed demo project."
      );
    } finally {
      setSeedingDemo(false);
    }
  }, [refreshProjects, selectProject, triggerRefresh]);

  const handlePrefetchNav = useCallback(
    (href: string) => {
      if (!selectedProjectId) return;
      if (href === "/dashboard") {
        prefetchQuery(queryKeys.overview(selectedProjectId, timeWindow), () =>
          api.getOverviewMetrics(selectedProjectId, timeWindow)
        );
        prefetchQuery(queryKeys.routes(selectedProjectId, timeWindow), () =>
          api.getRouteMetrics(selectedProjectId, timeWindow)
        );
        prefetchQuery(queryKeys.commits(selectedProjectId, timeWindow), () =>
          api.listGitCommits(selectedProjectId, timeWindow)
        );
      } else if (href === "/dashboard/llm") {
        prefetchQuery(queryKeys.llm(selectedProjectId, timeWindow), () =>
          api.getLlmMetrics(selectedProjectId, timeWindow)
        );
      } else if (href === "/dashboard/incidents") {
        prefetchQuery(queryKeys.incidents(selectedProjectId, "all"), () =>
          api.listIncidents(selectedProjectId)
        );
      } else if (href === "/dashboard/diagnostics") {
        prefetchQuery(queryKeys.aiConfig(selectedProjectId), () =>
          api.getAiConfig(selectedProjectId)
        );
      } else if (href === "/dashboard/settings") {
        prefetchQuery(queryKeys.apiKeys(selectedProjectId), () =>
          api.listApiKeys(selectedProjectId)
        );
        prefetchQuery(queryKeys.aiConfig(selectedProjectId), () =>
          api.getAiConfig(selectedProjectId)
        );
      }
    },
    [selectedProjectId, timeWindow]
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-canvas">
        <div className="flex items-center gap-2.5 text-xs font-medium text-text-secondary">
          <span className="h-2 w-2 animate-ping rounded-full bg-accent-primary" />
          Loading workspace...
        </div>
      </div>
    );
  }

  const pageTitle = getPageTitle(pathname);
  const showWindowControl =
    Boolean(selectedProject) && !pathname.startsWith("/dashboard/settings");

  return (
    <div className="flex min-h-screen flex-col bg-bg-canvas md:flex-row">
      <Sidebar
        pathname={pathname}
        user={user}
        projects={projects}
        selectedProjectId={selectedProjectId}
        selectedProject={selectedProject}
        theme={theme}
        mobileNavOpen={mobileNavOpen}
        seedingDemo={seedingDemo}
        seedError={seedError}
        onToggleMobileNav={() => setMobileNavOpen((open) => !open)}
        onCloseMobileNav={() => setMobileNavOpen(false)}
        onSelectProject={selectProject}
        onOpenCreateDrawer={() => setCreateDrawerOpen(true)}
        onSeedDemo={() => void handleSeedDemo()}
        onPrefetchNav={handlePrefetchNav}
        onChangeTheme={setTheme}
        onLogout={logout}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopCommandBar
          pageTitle={pageTitle}
          projects={projects}
          selectedProjectId={selectedProjectId}
          selectedProject={selectedProject}
          timeWindow={timeWindow}
          showWindowControl={showWindowControl}
          refreshSpin={refreshSpin}
          seedingDemo={seedingDemo}
          onSelectProject={selectProject}
          onOpenCreateDrawer={() => setCreateDrawerOpen(true)}
          onSeedDemo={() => void handleSeedDemo()}
          onChangeWindow={setWindow}
          onOpenChaosDrawer={() => setChaosDrawerOpen(true)}
          onRefresh={handleManualRefresh}
        />

        <main className="flex-1 p-4 sm:p-5">
          {!selectedProject ? (
            <OnboardingCard
              seedingDemo={seedingDemo}
              seedError={seedError}
              onSeedDemo={() => void handleSeedDemo()}
            />
          ) : (
            children
          )}
        </main>
      </div>

      <SlideDrawer
        open={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        title="New Project"
        subtitle="Create an isolated telemetry & LLM observability workspace"
        icon={
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-accent-primary/30 bg-[var(--nav-active-bg)] text-accent-primary">
            <FolderPlus className="h-4 w-4" />
          </div>
        }
      >
        <CreateProjectForm
          variant="drawer"
          onSuccess={() => setCreateDrawerOpen(false)}
          onCancel={() => setCreateDrawerOpen(false)}
        />
      </SlideDrawer>

      <SlideDrawer
        open={chaosDrawerOpen}
        onClose={() => setChaosDrawerOpen(false)}
        title="Chaos & Demo Studio"
        subtitle={
          selectedProject
            ? `Target: ${selectedProject.name}`
            : "Synthetic telemetry & demo seeding"
        }
        icon={
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#F59E42]/30 bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]">
            <Flame className="h-4 w-4" />
          </div>
        }
      >
        <ChaosControls />
      </SlideDrawer>
    </div>
  );
}
