"use client";

import { memo, useCallback, useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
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
  CHART_TICK_STYLE,
  CustomTooltipProps,
  SINGLE_POINT_DOT,
  TelemetryTooltip,
} from "@/components/charts/ChartTooltip";
import type { TimeSeriesPoint, TimeWindow } from "@/services/types";
import {
  formatBucketTime,
  formatCompactNumber,
  formatNumber,
  formatUsd,
} from "@/lib/formatters";

const formatTokenAxis = (v: number | string) => formatCompactNumber(Number(v));
const formatCostAxis = (v: number | string) => formatUsd(Number(v));
const formatLlmTooltipValue = (name: string, value: number) =>
  name.includes("Cost") ? formatUsd(value) : formatNumber(value);

function renderLlmTooltip(props: CustomTooltipProps) {
  return (
    <TelemetryTooltip
      active={props.active}
      payload={props.payload}
      label={props.label}
      valueFormatter={formatLlmTooltipValue}
    />
  );
}

export interface LlmSpendChartProps {
  data: Array<Pick<TimeSeriesPoint, "timestamp" | "llm_tokens" | "llm_cost_usd">>;
  window?: TimeWindow;
  hiddenSeries?: ReadonlySet<string>;
}

export const LlmSpendChart = memo(function LlmSpendChart({
  data,
  window = "24h",
  hiddenSeries,
}: LlmSpendChartProps) {
  const uid = useId().replace(/:/g, "");
  const tokGradId = `llmTok-${uid}`;
  const costGradId = `llmCost-${uid}`;

  const formatXAxis = useCallback(
    (v: string | number) => formatBucketTime(String(v), window),
    [window]
  );

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-text-muted">
        No LLM token telemetry in this window yet.
      </div>
    );
  }

  const singlePoint = data.length === 1;

  return (
    <div className="h-64 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={data} margin={CHART_MARGIN_DEFAULT}>
          <defs>
            <linearGradient id={tokGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={CHART_COLORS.violet}
                stopOpacity={0.26}
              />
              <stop
                offset="100%"
                stopColor={CHART_COLORS.violet}
                stopOpacity={0}
              />
            </linearGradient>
            <linearGradient id={costGradId} x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor={CHART_COLORS.magenta}
                stopOpacity={0.22}
              />
              <stop
                offset="100%"
                stopColor={CHART_COLORS.magenta}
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
            yAxisId="tokens"
            allowDecimals={false}
            tickFormatter={formatTokenAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={52}
          />
          <YAxis
            yAxisId="cost"
            orientation="right"
            tickFormatter={formatCostAxis}
            tick={CHART_TICK_STYLE}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip content={renderLlmTooltip} />
          {!hiddenSeries?.has("llm_tokens") && (
            <Area
              yAxisId="tokens"
              type="monotone"
              dataKey="llm_tokens"
              name="Total tokens"
              stroke={CHART_COLORS.violet}
              strokeWidth={2}
              fill={`url(#${tokGradId})`}
              dot={singlePoint ? SINGLE_POINT_DOT : false}
              activeDot={ACTIVE_POINT_DOT}
              isAnimationActive={false}
            />
          )}
          {!hiddenSeries?.has("llm_cost_usd") && (
            <Area
              yAxisId="cost"
              type="monotone"
              dataKey="llm_cost_usd"
              name="Cost (USD)"
              stroke={CHART_COLORS.magenta}
              strokeWidth={2}
              fill={`url(#${costGradId})`}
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

export default LlmSpendChart;
