"use client";

import { memo, useCallback, useId, useMemo } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ACTIVE_POINT_DOT,
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_MARGIN_DEFAULT,
  CHART_MARGIN_WITH_MARKERS,
  CHART_TICK_STYLE,
  computeVisibleMarkerLabels,
  CustomTooltipProps,
  SINGLE_POINT_DOT,
  TelemetryTooltip,
} from "@/components/charts/ChartTooltip";
import type { DeployMarker, TimeSeriesPoint, TimeWindow } from "@/services/types";
import { formatBucketTime, formatLatency } from "@/lib/formatters";

const formatLatencyAxis = (v: number | string) => formatLatency(Number(v));
const formatLatencyTooltipValue = (_name: string, value: number) =>
  formatLatency(value);

function renderLatencyTooltip(props: CustomTooltipProps) {
  return (
    <TelemetryTooltip
      active={props.active}
      payload={props.payload}
      label={props.label}
      valueFormatter={formatLatencyTooltipValue}
    />
  );
}

export interface LatencyChartProps {
  data: TimeSeriesPoint[];
  deployMarkers?: DeployMarker[];
  window?: TimeWindow;
  hiddenSeries?: ReadonlySet<string>;
}

export const LatencyChart = memo(function LatencyChart({
  data,
  deployMarkers = [],
  window = "24h",
  hiddenSeries,
}: LatencyChartProps) {
  const uid = useId().replace(/:/g, "");
  const p95GradId = `p95-${uid}`;
  const p50GradId = `p50-${uid}`;

  const formatXAxis = useCallback(
    (v: string | number) => formatBucketTime(String(v), window),
    [window]
  );

  const visibleLabels = useMemo(
    () => computeVisibleMarkerLabels(data, deployMarkers),
    [data, deployMarkers]
  );

  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-xs text-text-muted">
        No HTTP latency samples in this window yet.
      </div>
    );
  }

  const singlePoint = data.length === 1;
  const margin =
    deployMarkers.length > 0 ? CHART_MARGIN_WITH_MARKERS : CHART_MARGIN_DEFAULT;

  return (
    <div className="h-60 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={margin}>
          <defs>
            <linearGradient id={p95GradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={CHART_COLORS.amber}
                stopOpacity={0.22}
              />
              <stop
                offset="100%"
                stopColor={CHART_COLORS.amber}
                stopOpacity={0}
              />
            </linearGradient>
            <linearGradient id={p50GradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={CHART_COLORS.violet}
                stopOpacity={0.24}
              />
              <stop
                offset="100%"
                stopColor={CHART_COLORS.violet}
                stopOpacity={0}
              />
            </linearGradient>
          </defs>
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 3"
            stroke={CHART_GRID_STROKE}
          />
          <XAxis
            dataKey="timestamp"
            tickFormatter={formatXAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            minTickGap={26}
          />
          <YAxis
            tickFormatter={formatLatencyAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={54}
          />
          <Tooltip content={renderLatencyTooltip} />
          {deployMarkers.map((marker, idx) => (
            <ReferenceLine
              key={`${marker.timestamp}-${idx}`}
              x={marker.timestamp}
              stroke={CHART_COLORS.emerald}
              strokeOpacity={0.85}
              strokeDasharray="3 3"
              label={
                visibleLabels.has(marker.timestamp)
                  ? {
                      value: marker.label,
                      position: "top",
                      fill: CHART_COLORS.emerald,
                      fontSize: 10,
                      fontFamily:
                        "var(--font-jetbrains-mono), ui-monospace, monospace",
                    }
                  : undefined
              }
            />
          ))}
          {!hiddenSeries?.has("p95") && (
            <Area
              type="monotone"
              dataKey="p95_latency_ms"
              name="p95"
              stroke={CHART_COLORS.amber}
              strokeWidth={2}
              fill={`url(#${p95GradId})`}
              dot={singlePoint ? SINGLE_POINT_DOT : false}
              activeDot={ACTIVE_POINT_DOT}
              isAnimationActive={false}
            />
          )}
          {!hiddenSeries?.has("p50") && (
            <Area
              type="monotone"
              dataKey="p50_latency_ms"
              name="p50"
              stroke={CHART_COLORS.violet}
              strokeWidth={2}
              fill={`url(#${p50GradId})`}
              dot={singlePoint ? SINGLE_POINT_DOT : false}
              activeDot={ACTIVE_POINT_DOT}
              isAnimationActive={false}
            />
          )}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

export default LatencyChart;
