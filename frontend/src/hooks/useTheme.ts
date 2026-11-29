"use client";

import { useCallback, useEffect, useState } from "react";
import { STORAGE_KEYS, type ThemeId } from "@/config/constants";

function normalizeThemeId(raw: string | null): ThemeId {
  if (raw === "light" || raw === "dark" || raw === "default") {
    return raw;
  }
  return "default";
}

function applyThemeToDom(theme: ThemeId) {
  const root = document.documentElement;
  root.removeAttribute("data-theme");
  root.classList.remove("dark", "theme-default", "theme-hc-dark");
  if (theme === "default") {
    root.classList.add("dark", "theme-default");
  } else if (theme === "dark") {
    root.classList.add("dark", "theme-hc-dark");
  }
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>("default");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
      const resolved = normalizeThemeId(saved);
      applyThemeToDom(resolved);
      setThemeState(resolved);
    } catch {
      const root = document.documentElement;
      const fallback: ThemeId = root.classList.contains("theme-hc-dark")
        ? "dark"
        : root.classList.contains("theme-default") ||
          root.classList.contains("dark")
        ? "default"
        : "light";
      applyThemeToDom(fallback);
      setThemeState(fallback);
    }
  }, []);

  const setTheme = useCallback((next: ThemeId) => {
    applyThemeToDom(next);
    setThemeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  return { theme, setTheme };
}
