import type { HTMLAttributes } from "react";

export type BadgeVariant =
  | "neutral"
  | "emerald"
  | "amber"
  | "red"
  | "sky"
  | "violet";

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral:
    "border-border-subtle bg-bg-subtle text-text-secondary",
  emerald:
    "border-transparent bg-[var(--status-good-bg)] text-[var(--status-good-text)]",
  amber:
    "border-transparent bg-[var(--status-warn-bg)] text-[var(--status-warn-text)]",
  red:
    "border-transparent bg-[var(--status-crit-bg)] text-[var(--status-crit-text)]",
  sky:
    "border-accent-primary/25 bg-[var(--nav-active-bg)] text-accent-primary",
  violet:
    "border-accent-primary/25 bg-[var(--nav-active-bg)] text-accent-primary",
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-text-muted",
  emerald: "bg-[#22C55E]",
  amber: "bg-[#F59E42]",
  red: "bg-[#E8458B]",
  sky: "bg-accent-primary",
  violet: "bg-accent-primary",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

export function Badge({
  variant = "neutral",
  dot = false,
  className = "",
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium leading-tight ${BADGE_CLASSES[variant]} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASSES[variant]}`}
        />
      )}
      {children}
    </span>
  );
}
