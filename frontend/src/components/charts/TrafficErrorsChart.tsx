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
  CHART_COLORS,
  CHART_GRID_STROKE,
  CHART_MARGIN_DEFAULT,
  CHART_MARGIN_WITH_MARKERS,
  CHART_TICK_STYLE,
  computeVisibleMarkerLabels,
  CustomTooltipProps,
  TelemetryTooltip,
} from "@/components/charts/ChartTooltip";
import type { DeployMarker, TimeSeriesPoint, TimeWindow } from "@/services/types";
import {
  formatBucketTime,
  formatCompactNumber,
  formatNumber,
} from "@/lib/formatters";

const BAR_RADIUS: [number, number, number, number] = [3, 3, 0, 0];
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
  hiddenSeries?: ReadonlySet<string>;
}

export const TrafficErrorsChart = memo(function TrafficErrorsChart({
  data,
  deployMarkers = [],
  window = "24h",
  hiddenSeries,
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
      <div className="flex h-52 items-center justify-center text-xs text-text-muted">
        No traffic or error samples in this window yet.
      </div>
    );
  }

  const margin =
    deployMarkers.length > 0 ? CHART_MARGIN_WITH_MARKERS : CHART_MARGIN_DEFAULT;

  return (
    <div className="h-52 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <ComposedChart data={data} margin={margin}>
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
            allowDecimals={false}
            tickFormatter={formatCountAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <Tooltip content={renderTrafficTooltip} />
          {deployMarkers.map((marker, idx) => (
            <ReferenceLine
              key={`${marker.timestamp}-${idx}`}
              x={marker.timestamp}
              stroke={CHART_COLORS.emerald}
              strokeOpacity={0.8}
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
          {!hiddenSeries?.has("request_count") && (
            <Bar
              dataKey="request_count"
              name="Requests"
              fill="rgba(108, 95, 199, 0.45)"
              radius={BAR_RADIUS}
              isAnimationActive={false}
            />
          )}
          {!hiddenSeries?.has("error_4xx_count") && (
            <Bar
              dataKey="error_4xx_count"
              name="4xx errors"
              fill={CHART_COLORS.amber}
              radius={BAR_RADIUS}
              isAnimationActive={false}
            />
          )}
          {!hiddenSeries?.has("error_5xx_count") && (
            <Bar
              dataKey="error_5xx_count"
              name="5xx errors"
              fill={CHART_COLORS.magenta}
              radius={BAR_RADIUS}
              isAnimationActive={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
});

export default TrafficErrorsChart;
