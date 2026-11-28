import { randomUUID } from "node:crypto";
import type { TelemetryClient } from "./client.js";
import { getCurrentRequestId } from "./context.js";

export interface LlmTokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface TraceLlmOptions<TResult> {
  provider: string;
  model: string;
  requestId?: string;
  extractUsage?: (result: TResult) => LlmTokenUsage;
}

function defaultExtractUsage(result: unknown): LlmTokenUsage {
  if (!result || typeof result !== "object") {
    return { inputTokens: 0, outputTokens: 0 };
  }
  const obj = result as Record<string, unknown>;

  // OpenAI / Anthropic style: result.usage
  const usage = obj.usage as Record<string, unknown> | undefined;
  if (usage && typeof usage === "object") {
    const input =
      Number(usage.prompt_tokens ?? usage.input_tokens ?? 0) || 0;
    const output =
      Number(usage.completion_tokens ?? usage.output_tokens ?? 0) || 0;
    return { inputTokens: input, outputTokens: output };
  }

  // Gemini style: result.usageMetadata
  const gemUsage = obj.usageMetadata as Record<string, unknown> | undefined;
  if (gemUsage && typeof gemUsage === "object") {
    const input = Number(gemUsage.promptTokenCount ?? 0) || 0;
    const output = Number(gemUsage.candidatesTokenCount ?? 0) || 0;
    return { inputTokens: input, outputTokens: output };
  }

  return { inputTokens: 0, outputTokens: 0 };
}

function clampNonNegativeInt(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
}

/**
 * Wrap an async LLM call and emit an OpenTelemetry GenAI span linked to the active request_id.
 */
export async function traceLlmCall<TResult>(
  client: TelemetryClient,
  options: TraceLlmOptions<TResult>,
  fn: () => Promise<TResult>
): Promise<TResult> {
  const startNs = process.hrtime.bigint();
  const requestId = options.requestId ?? getCurrentRequestId();
  const spanId = randomUUID();

  let result: TResult;
  try {
    result = await fn();
  } catch (err) {
    const durationSec = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
    const errorMsg = err instanceof Error ? err.message : String(err);

    client.recordLlmSpan({
      request_id: requestId,
      span_id: spanId,
      "gen_ai.provider.name": options.provider,
      "gen_ai.request.model": options.model,
      "gen_ai.usage.input_tokens": 0,
      "gen_ai.usage.output_tokens": 0,
      "gen_ai.client.operation.duration": Math.round(durationSec * 10_000) / 10_000,
      status: "error",
      error_message: errorMsg,
    });
    throw err;
  }

  const durationSec = Number(process.hrtime.bigint() - startNs) / 1_000_000_000;
  let usage: LlmTokenUsage = { inputTokens: 0, outputTokens: 0 };
  try {
    const extracted = options.extractUsage
      ? options.extractUsage(result)
      : defaultExtractUsage(result);
    usage = {
      inputTokens: clampNonNegativeInt(extracted?.inputTokens),
      outputTokens: clampNonNegativeInt(extracted?.outputTokens),
    };
  } catch {
    // Telemetry usage extraction must never disrupt a successful LLM call.
  }

  client.recordLlmSpan({
    request_id: requestId,
    span_id: spanId,
    "gen_ai.provider.name": options.provider,
    "gen_ai.request.model": options.model,
    "gen_ai.usage.input_tokens": usage.inputTokens,
    "gen_ai.usage.output_tokens": usage.outputTokens,
    "gen_ai.client.operation.duration": Math.round(durationSec * 10_000) / 10_000,
    status: "ok",
  });
  return result;
}
