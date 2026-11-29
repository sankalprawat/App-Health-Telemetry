"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { STORAGE_KEYS } from "@/config/constants";
import { api } from "@/services/api";
import { clearStoredToken, getStoredToken, isAbortError } from "@/services/http";
import { clearAllCache, invalidateCache } from "@/services/swrCache";
import type { Project, TimeWindow, UserProfile } from "@/services/types";

interface DashboardContextValue {
  user: UserProfile | null;
  projects: Project[];
  selectedProjectId: string;
  selectedProject: Project | null;
  window: TimeWindow;
  loading: boolean;
  refreshTick: number;
  selectProject: (projectId: string) => void;
  setWindow: (window: TimeWindow) => void;
  triggerRefresh: () => void;
  refreshProjects: () => Promise<void>;
  createProject: (payload: {
    name: string;
    github_repo?: string;
    github_branch?: string;
  }) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
  updateProjectInState: (updated: Project) => void;
  logout: () => void;
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [windowVal, setWindowVal] = useState<TimeWindow>("24h");
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const selectProject = useCallback((projectId: string) => {
    setSelectedProjectId(projectId);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEYS.activeProjectId, projectId);
    }
  }, []);

  const refreshProjects = useCallback(async () => {
    const list = await api.listProjects();
    setProjects(list);
    setSelectedProjectId((current) => {
      if (current && list.some((p) => p.id === current)) return current;
      const saved =
        typeof window !== "undefined"
          ? window.localStorage.getItem(STORAGE_KEYS.activeProjectId)
          : null;
      if (saved && list.some((p) => p.id === saved)) return saved;
      return list[0]?.id ?? "";
    });
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      router.replace("/login");
      return;
    }

    const controller = new AbortController();

    async function bootstrap() {
      try {
        const [me, list] = await Promise.all([
          api.me({ signal: controller.signal }),
          api.listProjects({ signal: controller.signal }),
        ]);
        if (controller.signal.aborted) return;
        setUser(me);
        setProjects(list);
        const saved =
          typeof window !== "undefined"
            ? window.localStorage.getItem(STORAGE_KEYS.activeProjectId)
            : null;
        if (saved && list.some((p) => p.id === saved)) {
          setSelectedProjectId(saved);
        } else if (list.length > 0) {
          setSelectedProjectId(list[0].id);
        }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        clearStoredToken();
        router.replace("/login");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      controller.abort();
    };
  }, [router]);

  const createProject = useCallback(
    async (payload: {
      name: string;
      github_repo?: string;
      github_branch?: string;
    }) => {
      const created = await api.createProject(payload);
      setProjects((prev) => [created, ...prev]);
      selectProject(created.id);
      return created;
    },
    [selectProject]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      await api.deleteProject(projectId);
      if (typeof window !== "undefined") {
        try {
          if (
            window.localStorage.getItem(STORAGE_KEYS.activeProjectId) ===
            projectId
          ) {
            window.localStorage.removeItem(STORAGE_KEYS.activeProjectId);
          }
        } catch {
          // Ignore storage errors
        }
      }
      await refreshProjects();
    },
    [refreshProjects]
  );

  const updateProjectInState = useCallback((updated: Project) => {
    setProjects((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  }, []);

  const triggerRefresh = useCallback(() => {
    invalidateCache();
    setRefreshTick((t) => t + 1);
  }, []);

  const logout = useCallback(() => {
    clearAllCache();
    clearStoredToken();
    router.push("/login");
  }, [router]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  const value = useMemo<DashboardContextValue>(
    () => ({
      user,
      projects,
      selectedProjectId,
      selectedProject,
      window: windowVal,
      loading,
      refreshTick,
      selectProject,
      setWindow: setWindowVal,
      triggerRefresh,
      refreshProjects,
      createProject,
      deleteProject,
      updateProjectInState,
      logout,
    }),
    [
      user,
      projects,
      selectedProjectId,
      selectedProject,
      windowVal,
      loading,
      refreshTick,
      selectProject,
      triggerRefresh,
      refreshProjects,
      createProject,
      deleteProject,
      updateProjectInState,
      logout,
    ]
  );

  return (
    <DashboardContext.Provider value={value}>
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) {
    throw new Error("useDashboard must be used within a DashboardProvider.");
  }
  return ctx;
}
