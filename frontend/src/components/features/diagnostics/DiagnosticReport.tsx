import { CheckCircle2, GitCommitHorizontal } from "lucide-react";
import { Badge, Panel } from "@/components/ui";
import type { DiagnosticResponse } from "@/services/types";

interface DiagnosticReportProps {
  result: DiagnosticResponse;
}

export function DiagnosticReport({ result }: DiagnosticReportProps) {
  return (
    <div className="space-y-4">
      <Panel className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
          <h3 className="text-[13px] font-semibold text-text-primary">
            Diagnostic Summary
          </h3>
          <div className="flex items-center gap-2">
            <Badge variant="violet">
              <span className="font-mono">{result.model_used}</span>
            </Badge>
            <Badge variant={result.used_session_key ? "amber" : "emerald"}>
              {result.used_session_key ? "session-only" : "encrypted-saved"}
            </Badge>
          </div>
        </div>

        <p className="break-words text-xs leading-relaxed text-text-secondary">
          {result.summary}
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="min-w-0 rounded-xl border border-[var(--status-crit-text)]/25 bg-[var(--status-crit-bg)] p-3.5">
            <p className="mb-2 text-[10.5px] font-semibold tracking-wider text-[var(--status-crit-text)] uppercase">
              Suspected Weak Points
            </p>
            <ul className="space-y-1.5 break-words text-xs text-text-primary">
              {result.suspected_weak_points.map((item, idx) => (
                <li key={`${item}-${idx}`} className="flex gap-1.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--status-crit-text)]" />
                  <span>{item}</span>
                </li>
              ))}
              {result.suspected_weak_points.length === 0 && (
                <li className="text-text-secondary">None highlighted.</li>
              )}
            </ul>
          </div>

          <div className="min-w-0 rounded-xl border border-accent-primary/25 bg-[var(--nav-active-bg)] p-3.5">
            <p className="mb-2 text-[10.5px] font-semibold tracking-wider text-accent-primary uppercase">
              Correlated Commits
            </p>
            <ul className="space-y-1.5 break-words text-xs text-text-primary">
              {result.correlated_commits.map((item, idx) => (
                <li
                  key={`${item}-${idx}`}
                  className="flex min-w-0 items-start gap-1.5"
                >
                  <GitCommitHorizontal className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-primary" />
                  <span className="min-w-0 break-words font-mono text-[11px]">
                    {item}
                  </span>
                </li>
              ))}
              {result.correlated_commits.length === 0 && (
                <li className="text-text-secondary">
                  No correlated commits cited.
                </li>
              )}
            </ul>
          </div>

          <div className="min-w-0 rounded-xl border border-[var(--status-good-text)]/25 bg-[var(--status-good-bg)] p-3.5">
            <p className="mb-2 text-[10.5px] font-semibold tracking-wider text-[var(--status-good-text)] uppercase">
              Recommended Actions
            </p>
            <ul className="space-y-1.5 break-words text-xs text-text-primary">
              {result.recommended_actions.map((item, idx) => (
                <li key={`${item}-${idx}`} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-good-text)]" />
                  <span>{item}</span>
                </li>
              ))}
              {result.recommended_actions.length === 0 && (
                <li className="text-text-secondary">No actions listed.</li>
              )}
            </ul>
          </div>
        </div>
      </Panel>

      <Panel className="p-5">
        <h3 className="mb-3 text-[13px] font-semibold text-text-primary">
          Grounded pgvector Evidence ({result.evidence_sources.length})
        </h3>
        <div className="space-y-2.5">
          {result.evidence_sources.map((src, idx) => {
            const simPct = Math.max(
              0,
              Math.min(100, Math.round(src.score * 100))
            );
            return (
              <div
                key={`${src.source_id}-${idx}`}
                className="rounded-xl border border-border-subtle bg-bg-subtle p-3.5 text-xs"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="neutral">
                    <span className="font-mono uppercase">{src.source_type}</span>
                  </Badge>
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-bg-surface">
                      <div
                        className="h-full rounded-full bg-accent-primary"
                        style={{ width: `${simPct}%` }}
                      />
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-accent-primary">
                      {src.score.toFixed(3)}
                    </span>
                  </div>
                </div>
                <p className="max-h-44 overflow-y-auto break-words font-mono text-[11px] leading-relaxed text-text-secondary">
                  {src.excerpt}
                </p>
              </div>
            );
          })}
          {result.evidence_sources.length === 0 && (
            <p className="text-xs text-text-muted">
              No vector chunks matched yet (answered from live SQL rollups).
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
