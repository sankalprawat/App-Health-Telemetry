"use client";

import { memo, useCallback, useMemo } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CHART_GRID_STROKE,
  CHART_MARGIN_DEFAULT,
  CHART_MARGIN_WITH_MARKERS,
  CHART_TICK_STYLE,
  computeVisibleMarkerLabels,
  CustomTooltipProps,
  DeployMarker,
  TelemetryTooltip,
} from "@/components/charts/ChartTooltip";
import type { TimeSeriesPoint, TimeWindow } from "@/lib/api";
import {
  formatBucketTime,
  formatCompactNumber,
  formatNumber,
} from "@/lib/formatters";

const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];
const formatCountAxis = (v: number | string) => formatCompactNumber(Number(v));
const formatTrafficTooltipValue = (_name: string, value: number) =>
  formatNumber(value);

function renderTrafficTooltip(props: CustomTooltipProps) {
  return (
    <TelemetryTooltip
      active={props.active}
      payload={props.payload}
      label={props.label}
      valueFormatter={formatTrafficTooltipValue}
    />
  );
}

export interface TrafficErrorsChartProps {
  data: TimeSeriesPoint[];
  deployMarkers?: DeployMarker[];
  window?: TimeWindow;
}

export const TrafficErrorsChart = memo(function TrafficErrorsChart({
  data,
  deployMarkers = [],
  window = "24h",
}: TrafficErrorsChartProps) {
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
        No traffic or error samples in this window yet.
      </div>
    );
  }

  const margin =
    deployMarkers.length > 0 ? CHART_MARGIN_WITH_MARKERS : CHART_MARGIN_DEFAULT;

  return (
    <div className="h-64 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={data} margin={margin}>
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
            allowDecimals={false}
            tickFormatter={formatCountAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip content={renderTrafficTooltip} />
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
          <Bar
            dataKey="request_count"
            name="Requests"
            fill="rgba(16,185,129,0.35)"
            radius={BAR_RADIUS}
            isAnimationActive={false}
          />
          <Bar
            dataKey="error_4xx_count"
            name="4xx errors"
            fill="#f59e0b"
            radius={BAR_RADIUS}
            isAnimationActive={false}
          />
          <Bar
            dataKey="error_5xx_count"
            name="5xx errors"
            fill="#ef4444"
            radius={BAR_RADIUS}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

export default TrafficErrorsChart;
