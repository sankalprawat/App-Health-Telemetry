"use client";

import { formatDateTime } from "@/lib/formatters";

export interface DeployMarker {
  timestamp: string;
  label: string;
}

export const CHART_GRID_STROKE = "rgba(113,113,122,0.2)";
export const CHART_TICK_STYLE = { fontSize: 11, fill: "#71717a" };
export const CHART_MARGIN_DEFAULT = { top: 10, right: 16, left: 0, bottom: 0 };
export const CHART_MARGIN_WITH_MARKERS = {
  top: 26,
  right: 24,
  left: 0,
  bottom: 0,
};
export const SINGLE_POINT_DOT = { r: 4 };
export const ACTIVE_POINT_DOT = { r: 4 };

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
    <div className="rounded-lg border border-zinc-200 bg-white/95 px-3 py-2 text-xs shadow-lg backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <p className="mb-1.5 font-mono text-[11px] font-medium tabular-nums text-zinc-600 dark:text-zinc-400">
        {labelStr ? formatDateTime(labelStr) : ""}
      </p>
      <div className="space-y-1">
        {payload.map((entry, idx) => {
          const name = String(entry.name ?? "");
          const rawVal = Array.isArray(entry.value)
            ? entry.value[0]
            : entry.value;
          const val = Number(rawVal ?? 0);
          return (
            <div
              key={name || idx}
              className="flex items-center justify-between gap-4"
            >
              <span className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-300">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: entry.color || "#10b981" }}
                />
                {name}
              </span>
              <span className="font-mono font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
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
