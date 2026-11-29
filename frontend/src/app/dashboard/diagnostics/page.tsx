"use client";

import { Loader2, Sparkles } from "lucide-react";
import { ByokConfigBar } from "@/components/features/diagnostics/ByokConfigBar";
import { DiagnosticPromptBar } from "@/components/features/diagnostics/DiagnosticPromptBar";
import { DiagnosticReport } from "@/components/features/diagnostics/DiagnosticReport";
import { Button } from "@/components/ui";
import { useDiagnostics } from "@/hooks/useDiagnostics";

export default function DiagnosticsPage() {
  const diag = useDiagnostics();

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold tracking-tight text-text-primary">
            Incident-First RAG Diagnostics
          </h2>
          <p className="text-xs text-text-secondary">
            Synthesizes live SQL rollups with local FastEmbed{" "}
            <code className="rounded bg-bg-subtle px-1 py-0.5 font-mono text-[11px] text-accent-primary">
              pgvector
            </code>{" "}
            matches via your BYOK model.
          </p>
        </div>

        <Button
          variant="primary"
          size="sm"
          onClick={() => void diag.handlePinpoint()}
          disabled={diag.running}
        >
          {diag.running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {diag.running ? "Analyzing Telemetry..." : "Pinpoint Weak Points"}
        </Button>
      </div>

      <ByokConfigBar
        aiConfig={diag.aiConfig}
        useSessionOnly={diag.useSessionOnly}
        onToggleSessionOnly={diag.setUseSessionOnly}
        sessionPreset={diag.sessionPreset}
        onPresetChange={diag.handleSessionPresetChange}
        sessionModel={diag.sessionModel}
        onModelChange={diag.setSessionModel}
        sessionBaseUrl={diag.sessionBaseUrl}
        onBaseUrlChange={diag.setSessionBaseUrl}
        sessionKey={diag.sessionKey}
        onKeyChange={diag.setSessionKey}
      />

      <DiagnosticPromptBar
        question={diag.question}
        running={diag.running}
        onQuestionChange={diag.setQuestion}
        onSubmit={diag.handleAsk}
        onQuickPrompt={(prompt) => {
          diag.setQuestion(prompt);
          void diag.runQuestionQuery(prompt);
        }}
      />

      {diag.error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-4 py-3 text-xs text-[var(--status-crit-text)]"
        >
          {diag.error}
        </div>
      )}

      {diag.result && <DiagnosticReport result={diag.result} />}
    </div>
  );
}
