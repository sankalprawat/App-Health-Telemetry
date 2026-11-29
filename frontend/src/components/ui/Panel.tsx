import type { HTMLAttributes, ReactNode } from "react";

export function Panel({
  className = "",
  children,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-md border border-border-subtle bg-bg-surface [box-shadow:var(--panel-shadow)] ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export interface PanelHeaderProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PanelHeader({
  title,
  subtitle,
  icon,
  actions,
  className = "",
}: PanelHeaderProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-4 py-3 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        {icon && <div className="shrink-0">{icon}</div>}
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-semibold tracking-tight text-text-primary">
            {title}
          </h2>
          {subtitle && (
            <p className="truncate text-[11px] text-text-secondary">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      )}
    </div>
  );
}
