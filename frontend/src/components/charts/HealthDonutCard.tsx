"use client";

import { useState } from "react";
import { HelpCircle } from "lucide-react";
import { CHART_COLORS } from "@/components/charts/ChartTooltip";
import { TrafficErrorsChart } from "@/components/charts/TrafficErrorsChart";
import { Panel, SegmentedControl } from "@/components/ui";
import { formatCompactNumber, formatNumber } from "@/lib/formatters";
import type {
  DeployMarker,
  OverviewMetricsResponse,
  TimeWindow,
} from "@/services/types";

interface HealthDonutCardProps {
  overview: OverviewMetricsResponse | null;
  timeWindow: TimeWindow;
  deployMarkers: DeployMarker[];
  hiddenTraffic: ReadonlySet<string>;
  onToggleTrafficSeries: (key: string) => void;
  loading: boolean;
  isValidating: boolean;
}

type CardMode = "ring" | "timeline";

const MODE_OPTIONS: ReadonlyArray<{ value: CardMode; label: string }> = [
  { value: "ring", label: "Pie Chart" },
  { value: "timeline", label: "Bar Graph" },
];

export function HealthDonutCard({
  overview,
  timeWindow,
  deployMarkers,
  hiddenTraffic,
  onToggleTrafficSeries,
  loading,
  isValidating,
}: HealthDonutCardProps) {
  const [mode, setMode] = useState<CardMode>("ring");

  const total = overview?.total_requests ?? 0;
  const err4xx = overview?.error_4xx_count ?? 0;
  const err5xx = overview?.error_5xx_count ?? 0;
  const ok2xx = Math.max(0, total - err4xx - err5xx);
  const healthPct =
    overview && total > 0 ? Math.max(0, 100 - overview.error_rate_pct) : null;

  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  const breakdown = [
    {
      key: "2xx",
      label: "2xx OK",
      count: ok2xx,
      pct: total > 0 ? (ok2xx / total) * 100 : 0,
      color: CHART_COLORS.emerald,
    },
    {
      key: "4xx",
      label: "4xx Client",
      count: err4xx,
      pct: total > 0 ? (err4xx / total) * 100 : 0,
      color: CHART_COLORS.amber,
    },
    {
      key: "5xx",
      label: "5xx Server",
      count: err5xx,
      pct: total > 0 ? (err5xx / total) * 100 : 0,
      color: CHART_COLORS.magenta,
    },
  ];

  const activeSegments = total > 0 ? breakdown.filter((s) => s.count > 0) : [];

  let cumulativeOffset = 0;
  const arcs = activeSegments.map((seg) => {
    const rawLen = (seg.count / total) * circumference;
    const gap = activeSegments.length > 1 ? Math.min(3.5, rawLen * 0.2) : 0;
    const dashLen = Math.max(2, rawLen - gap);
    const arc = {
      ...seg,
      dasharray: `${dashLen} ${circumference - dashLen}`,
      dashoffset: -cumulativeOffset,
    };
    cumulativeOffset += rawLen;
    return arc;
  });

  return (
    <Panel className="flex h-full min-w-0 flex-col justify-between p-4">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <h2 className="text-[13px] font-semibold tracking-tight text-text-primary">
              Health Score
            </h2>
            <span
              title="Share of HTTP requests returning non-error 2xx responses in the active time window"
              className="text-text-muted"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </span>
            {isValidating && (
              <span
                title="Background sync"
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent-primary"
              />
            )}
          </div>
          <p className="text-[11px] text-text-secondary">
            Last <span className="font-mono">{timeWindow}</span> ·{" "}
            <span className="font-mono tabular-nums">
              {overview ? formatNumber(total) : "—"}
            </span>{" "}
            req
          </p>
        </div>

        <SegmentedControl
          ariaLabel="Health visualization mode"
          value={mode}
          onChange={setMode}
          options={MODE_OPTIONS}
          size="xs"
        />
      </div>

      {loading ? (
        <div className="flex h-60 items-center justify-center">
          <div className="h-36 w-36 animate-pulse rounded-full border-[13px] border-bg-subtle" />
        </div>
      ) : mode === "ring" ? (
        <div className="flex flex-1 flex-col items-center justify-between gap-3">
          <div className="relative flex h-44 w-44 items-center justify-center">
            <svg
              viewBox="0 0 180 180"
              className="h-full w-full -rotate-90"
              aria-hidden="true"
            >
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                stroke="var(--bg-subtle)"
                strokeWidth="13"
              />
              {arcs.map((arc) => (
                <circle
                  key={arc.key}
                  cx="90"
                  cy="90"
                  r={radius}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth="13"
                  strokeLinecap="butt"
                  strokeDasharray={arc.dasharray}
                  strokeDashoffset={arc.dashoffset}
                />
              ))}
            </svg>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-2xl font-bold tracking-tight tabular-nums text-text-primary">
                {healthPct !== null ? `${healthPct.toFixed(1)}%` : "—"}
              </span>
              <span className="mt-0.5 text-[10.5px] font-medium text-text-muted">
                {total > 0 ? "Success" : "No traffic"}
              </span>
            </div>
          </div>

          <div className="grid w-full grid-cols-3 divide-x divide-border-subtle rounded-md border border-border-subtle bg-bg-subtle/60 py-1.5 text-center">
            {breakdown.map((item) => (
              <div key={item.key} className="px-2">
                <div className="flex items-center justify-center gap-1 text-[10.5px] text-text-secondary">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.key}</span>
                </div>
                <p className="mt-0.5 font-mono text-[11.5px] font-semibold tabular-nums text-text-primary">
                  {overview ? formatCompactNumber(item.count) : "—"}
                  {overview && total > 0 && (
                    <span className="ml-1 text-[10px] font-normal text-text-muted">
                      ({item.pct.toFixed(0)}%)
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {[
              {
                key: "request_count",
                label: "Req",
                color: CHART_COLORS.violet,
              },
              {
                key: "error_4xx_count",
                label: "4xx",
                color: CHART_COLORS.amber,
              },
              {
                key: "error_5xx_count",
                label: "5xx",
                color: CHART_COLORS.magenta,
              },
            ].map((item) => {
              const hidden = hiddenTraffic.has(item.key);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleTrafficSeries(item.key)}
                  aria-pressed={!hidden}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 transition ${
                    hidden
                      ? "border-border-subtle bg-transparent text-text-muted line-through opacity-50"
                      : "border-border-strong bg-bg-subtle font-medium text-text-primary"
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </button>
              );
            })}
          </div>
          <TrafficErrorsChart
            data={overview?.timeseries ?? []}
            deployMarkers={deployMarkers}
            window={timeWindow}
            hiddenSeries={hiddenTraffic}
          />
        </div>
      )}
    </Panel>
  );
}
