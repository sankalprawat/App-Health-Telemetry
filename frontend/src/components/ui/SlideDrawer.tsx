"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export interface SlideDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
}

export function SlideDrawer({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
}: SlideDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        style={{ backgroundColor: "var(--bg-surface)" }}
        className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border-strong bg-[var(--bg-surface)] text-text-primary shadow-2xl"
      >
        <div
          style={{ backgroundColor: "var(--bg-canvas)" }}
          className="flex items-start justify-between gap-3 border-b border-border-subtle bg-[var(--bg-canvas)] px-5 py-4"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold tracking-tight text-text-primary">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-[11px] text-text-secondary">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="cursor-pointer rounded-md p-1.5 text-text-muted transition hover:bg-bg-subtle hover:text-text-primary"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
