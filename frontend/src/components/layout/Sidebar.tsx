"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronsUpDown,
  Cpu,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { ProjectSwitcher } from "@/components/layout/ProjectSwitcher";
import { NAV_ITEMS, THEME_OPTIONS, type ThemeId } from "@/config/constants";
import type { Project, UserProfile } from "@/services/types";

const NAV_ICONS: Record<string, typeof LayoutDashboard> = {
  "/dashboard": LayoutDashboard,
  "/dashboard/llm": Cpu,
  "/dashboard/incidents": AlertTriangle,
  "/dashboard/diagnostics": Sparkles,
  "/dashboard/settings": Settings,
};

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

interface SidebarProps {
  pathname: string;
  user: UserProfile | null;
  projects: Project[];
  selectedProjectId: string;
  selectedProject: Project | null;
  theme: ThemeId;
  mobileNavOpen: boolean;
  seedingDemo: boolean;
  seedError: string | null;
  onToggleMobileNav: () => void;
  onCloseMobileNav: () => void;
  onSelectProject: (projectId: string) => void;
  onOpenCreateDrawer: () => void;
  onSeedDemo: () => void;
  onPrefetchNav: (href: string) => void;
  onChangeTheme: (theme: ThemeId) => void;
  onLogout: () => void;
}

export function Sidebar({
  pathname,
  user,
  projects,
  selectedProjectId,
  selectedProject,
  theme,
  mobileNavOpen,
  seedingDemo,
  seedError,
  onToggleMobileNav,
  onCloseMobileNav,
  onSelectProject,
  onOpenCreateDrawer,
  onSeedDemo,
  onPrefetchNav,
  onChangeTheme,
  onLogout,
}: SidebarProps) {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  const activeThemeOption =
    THEME_OPTIONS.find((opt) => opt.id === theme) ?? THEME_OPTIONS[2];

  useEffect(() => {
    if (!themeMenuOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setThemeMenuOpen(false);
    }
    function onClickOutside(e: MouseEvent) {
      if (
        themeMenuRef.current &&
        !themeMenuRef.current.contains(e.target as Node)
      ) {
        setThemeMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, [themeMenuOpen]);

  return (
    <aside className="z-30 flex w-full flex-col border-b border-border-subtle bg-bg-surface md:sticky md:top-0 md:h-screen md:w-[200px] md:shrink-0 md:border-r md:border-b-0">
      <div className="flex h-12 items-center justify-between border-b border-border-subtle px-3.5">
        <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-accent-primary/30 bg-[var(--nav-active-bg)] text-[var(--accent-bright)]">
            <Activity className="h-3.5 w-3.5" />
          </div>
          <span className="truncate text-[13px] font-semibold tracking-tight text-text-primary">
            AppHealthTele
          </span>
        </Link>

        <button
          type="button"
          onClick={onToggleMobileNav}
          aria-label="Toggle navigation"
          aria-expanded={mobileNavOpen}
          className="cursor-pointer rounded-md border border-border-strong p-1 text-text-secondary transition hover:bg-bg-subtle hover:text-text-primary md:hidden"
        >
          {mobileNavOpen ? (
            <X className="h-4 w-4" />
          ) : (
            <Menu className="h-4 w-4" />
          )}
        </button>
      </div>

      <div
        className={`${
          mobileNavOpen ? "flex flex-col pb-4" : "hidden"
        } md:flex md:flex-1 md:flex-col md:overflow-y-auto md:pb-3`}
      >
        <div className="px-3 pt-3">
          <ProjectSwitcher
            projects={projects}
            selectedProjectId={selectedProjectId}
            selectedProject={selectedProject}
            seedingDemo={seedingDemo}
            onSelectProject={(projectId) => {
              onSelectProject(projectId);
              onCloseMobileNav();
            }}
            onOpenCreateDrawer={onOpenCreateDrawer}
            onSeedDemo={onSeedDemo}
          />

          {seedError && (
            <p
              role="alert"
              className="mb-3 rounded-md border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-2.5 py-1.5 text-[11px] text-[var(--status-crit-text)]"
            >
              {seedError}
            </p>
          )}
        </div>

        <nav aria-label="Dashboard navigation" className="space-y-0.5">
          <p className="mb-1 px-3.5 text-[10px] font-semibold tracking-wider text-text-muted uppercase">
            Telemetry
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = NAV_ICONS[item.href] ?? LayoutDashboard;
            const active =
              item.href === "/dashboard"
                ? normalizedPath === "/dashboard"
                : normalizedPath === item.href ||
                  normalizedPath.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => onPrefetchNav(item.href)}
                onFocus={() => onPrefetchNav(item.href)}
                aria-current={active ? "page" : undefined}
                className={`group flex items-center gap-2.5 border-l-[3px] px-3 py-2 text-xs transition-colors duration-150 ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-text)]"
                    : "border-transparent font-medium text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors duration-150 ${
                    active
                      ? "text-[var(--accent-bright)]"
                      : "text-text-muted group-hover:text-text-primary"
                  }`}
                />
                <span className="truncate">{item.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="ml-auto h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-bright)]"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto px-3 pt-4">
          <div className="border-t border-border-subtle pt-3">
            <div className="flex items-center gap-2 px-1">
              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border-strong bg-bg-subtle font-mono text-[10px] font-semibold text-text-primary">
                {getInitials(user?.full_name, user?.email)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] font-medium text-text-primary">
                  {user?.full_name || user?.email}
                </p>
                <p className="truncate text-[10px] text-text-muted">
                  {user?.email}
                </p>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-1.5">
              <div ref={themeMenuRef} className="relative min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setThemeMenuOpen((v) => !v)}
                  aria-haspopup="listbox"
                  aria-expanded={themeMenuOpen}
                  aria-label="Select color theme"
                  className="flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border border-border-strong bg-bg-subtle px-2 py-1.5 text-[11px] font-medium text-text-primary transition-colors duration-150 hover:border-accent-primary/50"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="flex h-3 w-3 shrink-0 overflow-hidden rounded-full border border-border-strong"
                    >
                      <span
                        className="h-full w-1/2"
                        style={{ backgroundColor: activeThemeOption.swatchBg }}
                      />
                      <span
                        className="h-full w-1/2"
                        style={{
                          backgroundColor: activeThemeOption.swatchAccent,
                        }}
                      />
                    </span>
                    <span className="truncate">{activeThemeOption.label}</span>
                  </span>
                  <ChevronsUpDown className="h-3 w-3 shrink-0 text-text-muted" />
                </button>

                {themeMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Available themes"
                    style={{ backgroundColor: "var(--bg-surface)" }}
                    className="absolute right-0 bottom-full left-0 z-50 mb-1.5 overflow-hidden rounded-md border border-border-strong bg-[var(--bg-surface)] p-1 shadow-xl"
                  >
                    <p className="px-2 py-1 text-[10px] font-semibold tracking-wider text-text-muted uppercase">
                      Theme
                    </p>
                    {THEME_OPTIONS.map((opt) => {
                      const selected = opt.id === theme;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => {
                            onChangeTheme(opt.id);
                            setThemeMenuOpen(false);
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded px-2 py-1.5 text-left text-[11px] transition-colors ${
                            selected
                              ? "bg-[var(--nav-active-bg)] font-semibold text-[var(--nav-active-text)]"
                              : "text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="flex h-3 w-3 shrink-0 overflow-hidden rounded-full border border-border-strong"
                            >
                              <span
                                className="h-full w-1/2"
                                style={{ backgroundColor: opt.swatchBg }}
                              />
                              <span
                                className="h-full w-1/2"
                                style={{ backgroundColor: opt.swatchAccent }}
                              />
                            </span>
                            <span className="truncate">{opt.label}</span>
                          </span>
                          {selected && (
                            <Check className="h-3 w-3 shrink-0 text-[var(--accent-bright)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onLogout}
                aria-label="Sign out"
                title="Sign out"
                className="flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-strong bg-bg-subtle px-2 py-1.5 text-[11px] font-medium text-text-secondary transition-colors duration-150 hover:border-[var(--status-crit-text)]/40 hover:bg-[var(--status-crit-bg)] hover:text-[var(--status-crit-text)]"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
