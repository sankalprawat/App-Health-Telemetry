"use client";

import { FolderPlus, Rocket } from "lucide-react";
import { CreateProjectForm } from "@/components/layout/CreateProjectForm";
import { Button, Panel } from "@/components/ui";

interface OnboardingCardProps {
  seedingDemo: boolean;
  seedError: string | null;
  onSeedDemo: () => void;
}

export function OnboardingCard({
  seedingDemo,
  seedError,
  onSeedDemo,
}: OnboardingCardProps) {
  return (
    <div className="mx-auto mt-10 max-w-md">
      <Panel className="p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-accent-primary/30 bg-[var(--nav-active-bg)] text-accent-primary">
          <FolderPlus className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-text-primary">
          Create your first workspace
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
          Projects isolate HTTP traffic, OTel GenAI spans, clustered incidents,
          and SHA-256 API keys.
        </p>

        <CreateProjectForm variant="onboarding" />

        <div className="my-4 flex items-center gap-3 text-[11px] text-text-muted">
          <span className="h-px flex-1 bg-border-subtle" />
          <span>or</span>
          <span className="h-px flex-1 bg-border-subtle" />
        </div>

        {seedError && (
          <p
            role="alert"
            className="mb-3 rounded-lg border border-[var(--status-crit-text)]/30 bg-[var(--status-crit-bg)] px-3 py-2 text-left text-xs text-[var(--status-crit-text)]"
          >
            {seedError}
          </p>
        )}

        <Button
          variant="secondary"
          size="md"
          disabled={seedingDemo}
          onClick={onSeedDemo}
          className="w-full border-accent-primary/30 bg-[var(--nav-active-bg)] text-accent-primary hover:brightness-95"
        >
          <Rocket className="h-3.5 w-3.5" />
          {seedingDemo ? "Seeding Demo..." : "Launch One-Click Seeded Demo"}
        </Button>
      </Panel>
    </div>
  );
}
