import type { FurnitureBlueprint, ValidationResult } from "@/types/furniture";

export type BuildStageId =
  | "prepare"
  | "ai_think"
  | "ai_stream"
  | "schema_parse"
  | "validate"
  | "ai_repair"
  | "finalize";

export type BuildLogStatus = "running" | "done" | "warning" | "error" | "info";

export type BuildErrorCode =
  | "service_unavailable"
  | "quota_exhausted"
  | "rate_limited"
  | "invalid_api_key"
  | "cancelled"
  | "api_error";

export const SERVICE_UNAVAILABLE_USER_MESSAGE =
  "AI servers are temporarily busy—please click Generate again in a few seconds";

export interface TokenUsage {
  promptTokens: number;
  thoughtsTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  apiCalls: number;
  estimatedCostUsd?: number;
}

export interface DailyTokenUsageRecord {
  dateKey: string;
  promptTokens: number;
  thoughtsTokens: number;
  outputTokens: number;
  cachedTokens: number;
  totalTokens: number;
  apiCalls: number;
  quotaExhaustedAt?: string;
  quotaMessage?: string;
}

export interface BuildLogEntry {
  id: string;
  timestampMs: number;
  elapsedMs: number;
  stage: BuildStageId;
  status: BuildLogStatus;
  title: string;
  detail?: string;
}

export interface BuildStreamMetrics {
  charsReceived: number;
  detectedMaterials: number;
  detectedParts: number;
  detectedConnections: number;
  detectedSteps: number;
  currentSection?: string;
}

export interface BuildErrorInfo {
  code: BuildErrorCode;
  message: string;
  status?: number;
  retryAfterSec?: number;
  details?: string;
}

export interface GenerateResultPayload {
  blueprint: FurnitureBlueprint;
  validation: ValidationResult;
  repaired: boolean;
  initialErrorCount: number;
  engine: "gemini" | "local_parametric";
  model?: string;
  usedFallback?: boolean;
  usage?: TokenUsage;
  note?: string;
}

export type GenerateStreamEvent =
  | {
      type: "log";
      stage: BuildStageId;
      status: BuildLogStatus;
      title: string;
      detail?: string;
    }
  | { type: "thought"; text: string }
  | { type: "metrics"; metrics: BuildStreamMetrics }
  | { type: "usage"; usage: TokenUsage }
  | { type: "result"; payload: GenerateResultPayload }
  | { type: "error"; error: BuildErrorInfo };

/**
 * Estimates API cost at Gemini 4 Hydrogen published standard rates:
 * $1.50 / 1M input tokens, $7.50 / 1M combined thinking + output tokens.
 */
export function estimateHydrogenCostUsd(usage: TokenUsage): number {
  const inputCost = (usage.promptTokens / 1_000_000) * 1.5;
  const outputCost =
    ((usage.thoughtsTokens + usage.outputTokens) / 1_000_000) * 7.5;
  return inputCost + outputCost;
}

export function formatTokenCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("en-US");
}
