import Link from "next/link";
import { KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
import {
  Badge,
  inputClassName,
  Panel,
  selectClassName,
} from "@/components/ui";
import type { AiConfigRead, ProviderPreset } from "@/services/types";

interface ByokConfigBarProps {
  aiConfig: AiConfigRead | null;
  useSessionOnly: boolean;
  onToggleSessionOnly: (value: boolean) => void;
  sessionPreset: ProviderPreset;
  onPresetChange: (preset: ProviderPreset) => void;
  sessionModel: string;
  onModelChange: (val: string) => void;
  sessionBaseUrl: string;
  onBaseUrlChange: (val: string) => void;
  sessionKey: string;
  onKeyChange: (val: string) => void;
}

export function ByokConfigBar({
  aiConfig,
  useSessionOnly,
  onToggleSessionOnly,
  sessionPreset,
  onPresetChange,
  sessionModel,
  onModelChange,
  sessionBaseUrl,
  onBaseUrlChange,
  sessionKey,
  onKeyChange,
}: ByokConfigBarProps) {
  return (
    <Panel className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
          <KeyRound className="h-4 w-4 shrink-0 text-accent-primary" />
          <span className="font-medium text-text-secondary">BYOK Key:</span>
          {aiConfig?.has_saved_key ? (
            <Badge variant="emerald">
              <ShieldCheck className="h-3 w-3 shrink-0" />
              <span className="font-mono">
                Saved: {aiConfig.provider_preset}/{aiConfig.model_name}
              </span>
            </Badge>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="amber">
                <ShieldAlert className="h-3 w-3 shrink-0" />
                No saved key
              </Badge>
              <Link
                href="/dashboard/settings"
                className="text-[11px] font-medium text-accent-primary hover:underline"
              >
                Save in Settings
              </Link>
            </div>
          )}
        </div>

        <label
          htmlFor="diag-session-toggle"
          className="flex cursor-pointer items-center gap-2 text-xs text-text-secondary select-none"
        >
          <input
            id="diag-session-toggle"
            type="checkbox"
            checked={useSessionOnly}
            onChange={(e) => onToggleSessionOnly(e.target.checked)}
            className="rounded border-border-strong accent-[var(--accent-primary)] [color-scheme:inherit]"
          />
          Session-only key (never persisted)
        </label>
      </div>

      {useSessionOnly && (
        <div className="mt-4 grid gap-3 border-t border-border-subtle pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="diag-session-preset"
              className="mb-1 block text-[11px] font-medium text-text-secondary"
            >
              Provider Preset
            </label>
            <select
              id="diag-session-preset"
              value={sessionPreset}
              onChange={(e) => onPresetChange(e.target.value as ProviderPreset)}
              className={selectClassName}
            >
              <option value="openai">OpenAI</option>
              <option value="anthropic">Anthropic</option>
              <option value="gemini">Google Gemini</option>
              <option value="custom">Custom (OpenAI-Compatible)</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="diag-session-model"
              className="mb-1 block text-[11px] font-medium text-text-secondary"
            >
              Model Name
            </label>
            <input
              id="diag-session-model"
              type="text"
              value={sessionModel}
              onChange={(e) => onModelChange(e.target.value)}
              placeholder="gpt-4o-mini"
              className={`${inputClassName} font-mono`}
            />
          </div>
          <div>
            <label
              htmlFor="diag-session-base-url"
              className="mb-1 block text-[11px] font-medium text-text-secondary"
            >
              Base URL{" "}
              {sessionPreset === "custom" ? "(required)" : "(custom only)"}
            </label>
            <input
              id="diag-session-base-url"
              type="url"
              disabled={sessionPreset !== "custom"}
              value={sessionPreset === "custom" ? sessionBaseUrl : ""}
              onChange={(e) => onBaseUrlChange(e.target.value)}
              placeholder={
                sessionPreset === "custom"
                  ? "https://openrouter.ai/api/v1"
                  : "Official provider endpoint"
              }
              className={inputClassName}
            />
          </div>
          <div>
            <label
              htmlFor="diag-session-key"
              className="mb-1 block text-[11px] font-medium text-text-secondary"
            >
              Session API Key
            </label>
            <input
              id="diag-session-key"
              type="password"
              value={sessionKey}
              onChange={(e) => onKeyChange(e.target.value)}
              placeholder="sk-..."
              className={`${inputClassName} font-mono`}
            />
          </div>
        </div>
      )}
    </Panel>
  );
}
