"use client";

import { formatDateTime } from "@/lib/formatters";
import type { DeployMarker } from "@/services/types";

export type { DeployMarker };

export const CHART_GRID_STROKE = "var(--border-subtle)";
export const CHART_TICK_STYLE = {
  fontSize: 10.5,
  fill: "var(--text-muted)",
  fontFamily: "var(--font-jetbrains-mono), ui-monospace, monospace",
};
export const CHART_MARGIN_DEFAULT = { top: 10, right: 12, left: 0, bottom: 0 };
export const CHART_MARGIN_WITH_MARKERS = {
  top: 26,
  right: 18,
  left: 0,
  bottom: 0,
};
export const SINGLE_POINT_DOT = { r: 4 };
export const ACTIVE_POINT_DOT = { r: 4, strokeWidth: 0 };

export const CHART_COLORS = {
  violet: "#6C5FC7",
  indigo: "#3C2273",
  magenta: "#E8458B",
  amber: "#F59E42",
  emerald: "#22C55E",
} as const;

export interface TooltipPayloadEntry {
  name?: string | number;
  value?: string | number | ReadonlyArray<string | number>;
  color?: string;
}

export interface CustomTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<TooltipPayloadEntry>;
  label?: string | number;
}

export interface TelemetryTooltipProps extends CustomTooltipProps {
  valueFormatter?: (name: string, value: number) => string;
}

export function TelemetryTooltip({
  active,
  payload,
  label,
  valueFormatter,
}: TelemetryTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  const labelStr = label !== undefined && label !== null ? String(label) : "";

  return (
    <div className="min-w-[172px] rounded-xl border border-border-strong bg-bg-surface px-3 py-2.5 text-xs shadow-lg">
      <p className="mb-2 border-b border-border-subtle pb-1.5 font-mono text-[10.5px] font-medium tabular-nums text-text-muted">
        {labelStr ? formatDateTime(labelStr) : ""}
      </p>
      <div className="space-y-1.5">
        {payload.map((entry, idx) => {
          const name = String(entry.name ?? "");
          const rawVal = Array.isArray(entry.value)
            ? entry.value[0]
            : entry.value;
          const val = Number(rawVal ?? 0);
          return (
            <div
              key={name || idx}
              className="flex items-center justify-between gap-5"
            >
              <span className="flex items-center gap-2 text-[11px] text-text-secondary">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: entry.color || CHART_COLORS.violet,
                  }}
                />
                {name}
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-text-primary">
                {valueFormatter ? valueFormatter(name, val) : val}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function computeVisibleMarkerLabels(
  data: ReadonlyArray<{ timestamp: string }>,
  markers: ReadonlyArray<DeployMarker>
): Set<string> {
  if (markers.length === 0 || data.length === 0) return new Set();

  const indexByTimestamp = new Map<string, number>();
  data.forEach((pt, idx) => {
    indexByTimestamp.set(pt.timestamp, idx);
  });

  const minBucketGap = Math.max(2, Math.floor(data.length / 6));
  const sorted = markers
    .map((m) => ({
      timestamp: m.timestamp,
      idx: indexByTimestamp.get(m.timestamp) ?? -1,
    }))
    .filter((m) => m.idx >= 0)
    .sort((a, b) => a.idx - b.idx);

  const visible = new Set<string>();
  let lastShownIdx = -Infinity;
  for (const item of sorted) {
    if (item.idx - lastShownIdx >= minBucketGap) {
      visible.add(item.timestamp);
      lastShownIdx = item.idx;
    }
  }
  return visible;
}
