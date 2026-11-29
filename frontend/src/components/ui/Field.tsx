import type { LabelHTMLAttributes } from "react";

export const inputClassName =
  "w-full rounded-md border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary placeholder:text-text-muted transition-colors duration-150 outline-none focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-accent-primary/25 disabled:cursor-not-allowed disabled:bg-bg-subtle disabled:opacity-60 [color-scheme:inherit]";

export const selectClassName =
  "w-full rounded-md border border-border-strong bg-bg-surface px-3 py-2 text-xs text-text-primary transition-colors duration-150 outline-none focus:border-accent-primary focus-visible:ring-2 focus-visible:ring-accent-primary/25 disabled:cursor-not-allowed disabled:bg-bg-subtle disabled:opacity-60 [color-scheme:inherit]";

export function FormLabel({
  className = "",
  children,
  ...props
}: LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={`mb-1.5 block text-xs font-medium text-text-secondary ${className}`}
      {...props}
    >
      {children}
    </label>
  );
}
