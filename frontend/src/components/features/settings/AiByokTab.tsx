import type { FormEvent } from "react";
import { Save, Sparkles } from "lucide-react";
import {
  Badge,
  Button,
  FormLabel,
  inputClassName,
  Panel,
  PanelHeader,
  selectClassName,
} from "@/components/ui";
import type { AiConfigRead, ProviderPreset } from "@/services/types";

interface AiByokTabProps {
  aiConfig: AiConfigRead | null;
  loading: boolean;
  aiPreset: ProviderPreset;
  onPresetChange: (preset: ProviderPreset) => void;
  aiModel: string;
  onModelChange: (val: string) => void;
  aiBaseUrl: string;
  onBaseUrlChange: (val: string) => void;
  aiApiKey: string;
  onApiKeyChange: (val: string) => void;
  savingAi: boolean;
  confirmDeleteAi: boolean;
  onConfirmDeleteAiChange: (val: boolean) => void;
  deletingAi: boolean;
  aiMessage: string | null;
  onSaveAiConfig: (e: FormEvent) => void;
  onDeleteAiConfig: () => void;
}

export function AiByokTab({
  aiConfig,
  loading,
  aiPreset,
  onPresetChange,
  aiModel,
  onModelChange,
  aiBaseUrl,
  onBaseUrlChange,
  aiApiKey,
  onApiKeyChange,
  savingAi,
  confirmDeleteAi,
  onConfirmDeleteAiChange,
  deletingAi,
  aiMessage,
  onSaveAiConfig,
  onDeleteAiConfig,
}: AiByokTabProps) {
  return (
    <Panel>
      <PanelHeader
        icon={<Sparkles className="h-4 w-4 text-accent-primary" />}
        title="Optional BYOK AI Provider (LiteLLM)"
        subtitle="Fernet-encrypted at rest · Core telemetry remains 100% functional without AI"
        actions={
          loading ? (
            <Badge variant="neutral">Loading...</Badge>
          ) : aiConfig?.has_saved_key ? (
            <Badge variant="emerald" dot>
              <span className="font-mono">
                {aiConfig.provider_preset}/{aiConfig.model_name}
              </span>
            </Badge>
          ) : (
            <Badge variant="neutral">Not configured</Badge>
          )
        }
      />

      <form onSubmit={onSaveAiConfig} className="grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <FormLabel htmlFor="settings-ai-preset">Provider Preset</FormLabel>
          <select
            id="settings-ai-preset"
            value={aiPreset}
            onChange={(e) => onPresetChange(e.target.value as ProviderPreset)}
            className={selectClassName}
          >
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="gemini">Google Gemini</option>
            <option value="custom">
              Custom OpenAI-Compatible (OpenRouter/Groq/Ollama)
            </option>
          </select>
        </div>
        <div>
          <FormLabel htmlFor="settings-ai-model">Model Name</FormLabel>
          <input
            id="settings-ai-model"
            type="text"
            required
            value={aiModel}
            onChange={(e) => onModelChange(e.target.value)}
            placeholder="gpt-4o-mini"
            className={`${inputClassName} font-mono`}
          />
        </div>
        <div>
          <FormLabel htmlFor="settings-ai-base-url">
            Base URL{" "}
            {aiPreset === "custom" ? "(required)" : "(custom preset only)"}
          </FormLabel>
          <input
            id="settings-ai-base-url"
            type="url"
            required={aiPreset === "custom"}
            disabled={aiPreset !== "custom"}
            value={aiPreset === "custom" ? aiBaseUrl : ""}
            onChange={(e) => onBaseUrlChange(e.target.value)}
            placeholder={
              aiPreset === "custom"
                ? "https://openrouter.ai/api/v1"
                : "Uses official provider endpoint"
            }
            className={inputClassName}
          />
        </div>
        <div>
          <FormLabel htmlFor="settings-ai-api-key">
            API Key (Fernet encrypted at rest)
          </FormLabel>
          <input
            id="settings-ai-api-key"
            type="password"
            required
            value={aiApiKey}
            onChange={(e) => onApiKeyChange(e.target.value)}
            placeholder={
              aiConfig?.has_saved_key
                ? "•••••••• (saved — enter new key to update)"
                : "sk-..."
            }
            className={`${inputClassName} font-mono`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 sm:col-span-2">
          <span className="text-xs font-medium text-[var(--status-good-text)]">
            {aiMessage ?? ""}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {aiConfig?.has_saved_key &&
              (confirmDeleteAi ? (
                <>
                  <span className="text-xs text-[var(--status-crit-text)]">
                    Delete saved key?
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    disabled={deletingAi}
                    onClick={onDeleteAiConfig}
                  >
                    {deletingAi ? "Removing..." : "Confirm Remove"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={deletingAi}
                    onClick={() => onConfirmDeleteAiChange(false)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onConfirmDeleteAiChange(true)}
                  className="border-[var(--status-crit-text)]/35 text-[var(--status-crit-text)] hover:bg-[var(--status-crit-bg)]"
                >
                  Remove Key
                </Button>
              ))}
            <Button type="submit" variant="primary" disabled={savingAi}>
              <Save className="h-3.5 w-3.5" />
              {savingAi ? "Encrypting..." : "Save BYOK Key"}
            </Button>
          </div>
        </div>
      </form>
    </Panel>
  );
}
