import type { FormEvent } from "react";
import { Check, Copy, KeyRound, Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  inputClassName,
  Panel,
  PanelHeader,
} from "@/components/ui";
import type { ApiKeyCreated, ApiKeyItem } from "@/services/types";

interface ApiKeysTabProps {
  apiKeys: ApiKeyItem[];
  loading: boolean;
  newKeyName: string;
  onNewKeyNameChange: (val: string) => void;
  creatingKey: boolean;
  onCreateKey: (e: FormEvent) => void;
  newlyCreatedKey: ApiKeyCreated | null;
  copiedKey: boolean;
  onCopyRawKey: () => void;
  confirmRevokeKeyId: string | null;
  onConfirmRevokeChange: (id: string | null) => void;
  revokingKeyId: string | null;
  onRevokeKey: (id: string) => void;
}

export function ApiKeysTab({
  apiKeys,
  loading,
  newKeyName,
  onNewKeyNameChange,
  creatingKey,
  onCreateKey,
  newlyCreatedKey,
  copiedKey,
  onCopyRawKey,
  confirmRevokeKeyId,
  onConfirmRevokeChange,
  revokingKeyId,
  onRevokeKey,
}: ApiKeysTabProps) {
  return (
    <Panel>
      <PanelHeader
        icon={<KeyRound className="h-4 w-4 text-accent-primary" />}
        title="Project API Keys"
        subtitle="Stored as SHA-256 hashes · Used by push SDKs via X-API-Key"
      />

      <div className="space-y-4 p-5">
        <form onSubmit={onCreateKey} className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            required
            aria-label="New API key label"
            value={newKeyName}
            onChange={(e) => onNewKeyNameChange(e.target.value)}
            placeholder="Key label (e.g. Production FastAPI)"
            className={`${inputClassName} flex-1`}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={creatingKey || !newKeyName.trim()}
          >
            <Plus className="h-3.5 w-3.5" />
            {creatingKey ? "Generating..." : "Generate Key"}
          </Button>
        </form>

        {newlyCreatedKey && (
          <div className="rounded-xl border border-[var(--status-good-text)]/30 bg-[var(--status-good-bg)] p-4">
            <p className="text-xs font-medium text-[var(--status-good-text)]">
              Copy your API key now — it will never be displayed again:
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg border border-[#33274D] bg-bg-terminal px-3 py-2 font-mono text-xs text-[#4ADE80]">
                {newlyCreatedKey.raw_key}
              </code>
              <Button variant="secondary" size="sm" onClick={onCopyRawKey}>
                {copiedKey ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-good-text)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey ? "Copied" : "Copy"}
              </Button>
            </div>
          </div>
        )}

        <div className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle">
          {loading ? (
            Array.from({ length: 2 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3">
                <div className="h-4 w-44 animate-pulse rounded bg-bg-subtle" />
                <div className="mt-1.5 h-3 w-28 animate-pulse rounded bg-bg-subtle" />
              </div>
            ))
          ) : (
            <>
              {apiKeys.map((key) => {
                const isConfirming = confirmRevokeKeyId === key.id;
                const isRevoking = revokingKeyId === key.id;
                return (
                  <div
                    key={key.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors hover:bg-bg-subtle/60"
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        title={key.name}
                        className="truncate font-medium text-text-primary"
                      >
                        {key.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-text-muted">
                        {key.key_prefix}••••••••
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {key.revoked_at ? (
                        <Badge variant="red">Revoked</Badge>
                      ) : isConfirming ? (
                        <>
                          <span className="text-[11px] text-[var(--status-crit-text)]">
                            Revoke?
                          </span>
                          <Button
                            variant="danger"
                            size="xs"
                            disabled={isRevoking}
                            onClick={() => onRevokeKey(key.id)}
                          >
                            {isRevoking ? "Revoking..." : "Confirm"}
                          </Button>
                          <Button
                            variant="secondary"
                            size="xs"
                            disabled={isRevoking}
                            onClick={() => onConfirmRevokeChange(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <>
                          <Badge variant="emerald" dot>
                            Active
                          </Badge>
                          <button
                            type="button"
                            onClick={() => onConfirmRevokeChange(key.id)}
                            aria-label={`Revoke API key ${key.name}`}
                            className="cursor-pointer rounded-md p-1.5 text-text-muted transition hover:bg-[var(--status-crit-bg)] hover:text-[var(--status-crit-text)]"
                            title="Revoke key"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
              {apiKeys.length === 0 && (
                <p className="px-4 py-6 text-center text-xs text-text-muted">
                  No API keys generated yet for this project.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Panel>
  );
}
