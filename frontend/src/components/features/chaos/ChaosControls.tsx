"use client";

import {
  Coins,
  Flame,
  Gauge,
  GitCommitHorizontal,
  Loader2,
  Rocket,
  ServerCrash,
} from "lucide-react";
import { Badge, Button, Panel } from "@/components/ui";
import { useChaosStudio } from "@/hooks/useChaosStudio";
import type { ChaosScenario } from "@/services/types";

interface ScenarioMeta {
  id: ChaosScenario;
  title: string;
  description: string;
  cta: string;
  activeLabel: string;
  icon: typeof ServerCrash;
  accentClass: string;
}

const SCENARIOS: readonly ScenarioMeta[] = [
  {
    id: "503_spike",
    title: "503 Checkout Spike",
    description:
      "Injects bursts of HTTP 503 errors on checkout routes with clustered stack traces and a suspect deploy commit.",
    cta: "Inject 503 Spike",
    activeLabel: "Injecting 503s...",
    icon: ServerCrash,
    accentClass:
      "text-[var(--status-crit-text)] bg-[var(--status-crit-bg)] border-[var(--status-crit-text)]/25",
  },
  {
    id: "latency_regression",
    title: "Latency Regression",
    description:
      "Simulates a sharp p95 latency jump across core endpoints alongside a correlating commit marker.",
    cta: "Simulate Regression",
    activeLabel: "Simulating...",
    icon: Gauge,
    accentClass:
      "text-[var(--status-warn-text)] bg-[var(--status-warn-bg)] border-[var(--status-warn-text)]/25",
  },
  {
    id: "token_leak",
    title: "LLM Token Leak",
    description:
      "Emits runaway OTel GenAI spans with bloated prompt tokens and elevated USD spend linked to a commit.",
    cta: "Simulate Token Leak",
    activeLabel: "Simulating...",
    icon: Coins,
    accentClass:
      "text-accent-primary bg-[var(--nav-active-bg)] border-accent-primary/25",
  },
];

export function ChaosControls() {
  const {
    selectedProjectId,
    activeScenario,
    seedingDemo,
    lastResult,
    seedNotice,
    error,
    handleInject,
    handleSeedDemo,
  } = useChaosStudio();

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-[#F59E42]/45 bg-[var(--banner-warn-bg)] p-3.5 text-xs text-text-primary">
        <div className="flex items-start gap-2.5">
          <Flame className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn-text)]" />
          <p className="text-[11px] leading-relaxed text-text-secondary">
            Triggers real telemetry ingestion, deterministic incident clustering,
            commit deploy markers, and local{" "}
            <code className="font-mono font-semibold text-[var(--status-warn-text)]">
              pgvector
            </code>{" "}
            embeddings for the active project.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-3.5 py-2.5 text-xs text-[var(--status-crit-text)]"
        >
          {error}
        </div>
      )}

      <div className="space-y-3">
        {SCENARIOS.map((item) => {
          const Icon = item.icon;
          const isRunning = activeScenario === item.id;
          return (
            <Panel key={item.id} className="border-border-strong bg-bg-surface p-4">
              <div className="flex items-start gap-3">
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${item.accentClass}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-semibold text-text-primary">
                    {item.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                    {item.description}
                  </p>
                  <div className="mt-3">
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={
                        !selectedProjectId ||
                        activeScenario !== null ||
                        seedingDemo
                      }
                      onClick={() => void handleInject(item.id)}
                    >
                      {isRunning ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Icon className="h-3 w-3" />
                      )}
                      {isRunning ? item.activeLabel : item.cta}
                    </Button>
                  </div>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      {lastResult && (
        <Panel className="border-[var(--status-good-text)]/30 bg-[var(--status-good-bg)] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--status-good-text)]">
              Injection Applied
            </span>
            <Badge variant="violet" dot>
              <GitCommitHorizontal className="h-3 w-3" />
              <span className="font-mono">
                {lastResult.suspect_commit_sha.slice(0, 7)}
              </span>
            </Badge>
          </div>
          <p className="mt-1.5 text-[11px] text-text-primary">
            <strong className="font-mono tabular-nums">
              {lastResult.http_events_injected}
            </strong>{" "}
            HTTP events ·{" "}
            <strong className="font-mono tabular-nums">
              {lastResult.llm_spans_injected}
            </strong>{" "}
            LLM spans ·{" "}
            <strong className="font-mono tabular-nums">
              {lastResult.incidents_touched}
            </strong>{" "}
            incident(s)
          </p>
          <p className="mt-1 truncate font-mono text-[10.5px] text-text-secondary">
            {lastResult.suspect_commit_message}
          </p>
        </Panel>
      )}

      <div className="border-t border-border-subtle pt-4">
        <Panel className="p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent-primary/30 bg-[var(--nav-active-bg)] text-accent-primary">
              <Rocket className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-semibold text-text-primary">
                Seeded Demo Project
              </h3>
              <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                Creates or idempotently resets the baseline{" "}
                <span className="font-medium text-text-primary">
                  Demo E-Commerce &amp; AI Chat
                </span>{" "}
                workspace with 6h of traffic, LLM spans, and commits.
              </p>
              <div className="mt-3">
                <Button
                  variant="primary"
                  size="xs"
                  disabled={seedingDemo || activeScenario !== null}
                  onClick={() => void handleSeedDemo()}
                >
                  {seedingDemo ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Rocket className="h-3 w-3" />
                  )}
                  {seedingDemo ? "Seeding Demo..." : "Seed / Reset Demo"}
                </Button>
              </div>
              {seedNotice && (
                <p className="mt-2 text-[11px] text-[var(--status-good-text)]">
                  {seedNotice}
                </p>
              )}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
