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
  CHART_GRID_STROKE,
  CHART_MARGIN_DEFAULT,
  CHART_MARGIN_WITH_MARKERS,
  CHART_TICK_STYLE,
  computeVisibleMarkerLabels,
  CustomTooltipProps,
  DeployMarker,
  SINGLE_POINT_DOT,
  TelemetryTooltip,
} from "@/components/charts/ChartTooltip";
import type { TimeSeriesPoint, TimeWindow } from "@/lib/api";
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
}

export const LatencyChart = memo(function LatencyChart({
  data,
  deployMarkers = [],
  window = "24h",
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
      <div className="flex h-64 items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
        No HTTP latency samples in this window yet.
      </div>
    );
  }

  const singlePoint = data.length === 1;
  const margin =
    deployMarkers.length > 0 ? CHART_MARGIN_WITH_MARKERS : CHART_MARGIN_DEFAULT;

  return (
    <div className="h-64 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={margin}>
          <defs>
            <linearGradient id={p95GradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
            </linearGradient>
            <linearGradient id={p50GradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10b981" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
          <XAxis
            dataKey="timestamp"
            tickFormatter={formatXAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            minTickGap={24}
          />
          <YAxis
            tickFormatter={formatLatencyAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip content={renderLatencyTooltip} />
          {deployMarkers.map((marker, idx) => (
            <ReferenceLine
              key={`${marker.timestamp}-${idx}`}
              x={marker.timestamp}
              stroke="#38bdf8"
              strokeDasharray="4 4"
              label={
                visibleLabels.has(marker.timestamp)
                  ? {
                      value: marker.label,
                      position: "top",
                      fill: "#38bdf8",
                      fontSize: 10,
                    }
                  : undefined
              }
            />
          ))}
          <Area
            type="monotone"
            dataKey="p95_latency_ms"
            name="p95 latency"
            stroke="#f59e0b"
            strokeWidth={2}
            fill={`url(#${p95GradId})`}
            dot={singlePoint ? SINGLE_POINT_DOT : false}
            activeDot={ACTIVE_POINT_DOT}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="p50_latency_ms"
            name="p50 latency"
            stroke="#10b981"
            strokeWidth={2}
            fill={`url(#${p50GradId})`}
            dot={singlePoint ? SINGLE_POINT_DOT : false}
            activeDot={ACTIVE_POINT_DOT}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
});

export default LatencyChart;
