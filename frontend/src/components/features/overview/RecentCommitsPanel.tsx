import { GitCommitHorizontal, RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Panel, PanelHeader } from "@/components/ui";
import { formatRelativeTime } from "@/lib/formatters";
import type { GitCommitRead, Project } from "@/services/types";

interface RecentCommitsPanelProps {
  project: Project | null;
  commits: GitCommitRead[];
  loading: boolean;
  syncingGit: boolean;
  syncNotice: string | null;
  onSyncGitNow: () => void;
}

export function RecentCommitsPanel({
  project,
  commits,
  loading,
  syncingGit,
  syncNotice,
  onSyncGitNow,
}: RecentCommitsPanelProps) {
  return (
    <Panel>
      <PanelHeader
        icon={<GitCommitHorizontal className="h-4 w-4 text-accent-primary" />}
        title="Recent Deploys & Git Commits"
        subtitle={
          project?.github_repo
            ? `ETag polling (5m active) · ${project.github_repo}@${project.github_branch}`
            : "Configure a GitHub repository in Settings to sync commit markers"
        }
        actions={
          <>
            {syncNotice && <Badge variant="violet">{syncNotice}</Badge>}
            <Button
              variant="secondary"
              size="xs"
              onClick={onSyncGitNow}
              disabled={syncingGit || !project?.github_repo}
            >
              <RefreshCw
                className={`h-3 w-3 ${syncingGit ? "animate-spin" : ""}`}
              />
              {syncingGit ? "Syncing..." : "Sync Now"}
            </Button>
          </>
        }
      />

      <div className="divide-y divide-border-subtle">
        {loading ? (
          Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="px-5 py-3">
              <div className="h-4 w-2/3 animate-pulse rounded bg-bg-subtle" />
              <div className="mt-2 h-3 w-1/3 animate-pulse rounded bg-bg-subtle" />
            </div>
          ))
        ) : (
          <>
            {commits.map((commit) => (
              <div
                key={commit.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-xs transition-colors hover:bg-bg-subtle/60"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5">
                    <Badge variant="violet">
                      <span className="font-mono font-semibold">
                        {commit.commit_sha.slice(0, 7)}
                      </span>
                    </Badge>
                    <span className="truncate font-medium text-text-primary">
                      {commit.message.split("\n")[0]}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[11px] text-text-secondary">
                    {commit.author_name} ·{" "}
                    {commit.files_changed
                      ? `${commit.files_changed.length} file(s) changed`
                      : "Metadata synced"}
                  </p>
                </div>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
                  {formatRelativeTime(commit.committed_at)}
                </span>
              </div>
            ))}
            {commits.length === 0 && (
              <EmptyState
                icon={<GitCommitHorizontal className="h-4 w-4" />}
                title="No Git commits in this window"
                description={
                  project?.github_repo
                    ? "Click Sync Now to fetch the latest commits."
                    : "Set a GitHub repository in Settings or run Chaos Studio to plot deploy markers."
                }
              />
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
