"use client";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  badge?: string | number;
}

export interface SegmentedControlProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  ariaLabel: string;
  size?: "xs" | "sm";
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  size = "xs",
  className = "",
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex items-center divide-x divide-border-subtle overflow-hidden rounded-md border border-border-strong bg-bg-surface ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex cursor-pointer items-center gap-1.5 font-medium transition-colors duration-150 ${
              size === "xs"
                ? "h-7 px-2.5 text-[11px]"
                : "h-8 px-3 text-xs"
            } ${
              active
                ? "bg-[var(--accent-primary)] font-semibold text-white"
                : "bg-transparent text-text-secondary hover:bg-bg-subtle hover:text-text-primary"
            }`}
          >
            <span>{opt.label}</span>
            {opt.badge !== undefined && (
              <span
                className={`rounded px-1 py-0.2 font-mono text-[10px] tabular-nums ${
                  active
                    ? "bg-white/20 text-white"
                    : "bg-bg-subtle text-text-secondary"
                }`}
              >
                {opt.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
