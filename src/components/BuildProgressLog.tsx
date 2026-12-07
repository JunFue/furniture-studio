"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Info,
  KeyRound,
  Loader2,
  Minimize2,
  RotateCcw,
  Sparkles,
  Square,
  Terminal,
  Zap,
} from "lucide-react";
import {
  formatTokenCount,
  type BuildErrorInfo,
  type BuildLogEntry,
  type BuildStageId,
  type BuildStreamMetrics,
  type DailyTokenUsageRecord,
  type TokenUsage,
} from "@/types/buildProgress";

interface BuildProgressLogProps {
  variant: "overlay" | "compact";
  isGenerating: boolean;
  logs: BuildLogEntry[];
  metrics: BuildStreamMetrics | null;
  thoughtText: string;
  startedAt: number | null;
  durationMs: number | null;
  engineLabel: string;
  liveUsage: TokenUsage | null;
  lastBuildUsage: TokenUsage | null;
  dailyUsage: DailyTokenUsageRecord;
  lastError: BuildErrorInfo | null;
  overlayMinimized?: boolean;
  onExpandOverlay?: () => void;
  onMinimizeOverlay?: () => void;
  onCancel: () => void;
  onRetryLocalEngine?: () => void;
  onOpenSettings?: () => void;
  onResetDailyUsage?: () => void;
}

const STAGE_ORDER: Array<{ id: BuildStageId; label: string }> = [
  { id: "prepare", label: "Prepare" },
  { id: "ai_think", label: "Reasoning" },
  { id: "ai_stream", label: "Geometry" },
  { id: "validate", label: "Validator" },
  { id: "ai_repair", label: "Auto-Repair" },
  { id: "finalize", label: "Ready" },
];

function formatStopwatch(ms: number): string {
  const safe = Math.max(0, ms);
  const totalSec = safe / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${secs.toFixed(1).padStart(4, "0")}`;
}

function formatOffset(ms: number): string {
  return `+${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function StageStatusIcon({
  status,
  className = "h-3.5 w-3.5",
}: {
  status: BuildLogEntry["status"];
  className?: string;
}) {
  if (status === "running") {
    return <Loader2 className={`${className} animate-spin text-[#B45309]`} />;
  }
  if (status === "done") {
    return <CheckCircle2 className={`${className} text-[#15803D]`} />;
  }
  if (status === "warning") {
    return <AlertTriangle className={`${className} text-[#D97706]`} />;
  }
  if (status === "error") {
    return <AlertCircle className={`${className} text-[#B91C1C]`} />;
  }
  return <Info className={`${className} text-[#57534E]`} />;
}

export function getActiveStageLabel(logs: BuildLogEntry[]): string {
  const last = logs[logs.length - 1];
  if (!last) return "Building…";
  if (last.stage === "prepare") return "Preparing…";
  if (last.stage === "ai_think") return "Reasoning…";
  if (last.stage === "ai_stream") return "Streaming…";
  if (last.stage === "schema_parse") return "Parsing JSON…";
  if (last.stage === "validate") return "Validating…";
  if (last.stage === "ai_repair") return "Repairing…";
  if (last.stage === "finalize") return "Finalizing…";
  return "Building…";
}

export default function BuildProgressLog({
  variant,
  isGenerating,
  logs,
  metrics,
  thoughtText,
  startedAt,
  durationMs,
  engineLabel,
  liveUsage,
  lastBuildUsage,
  dailyUsage,
  lastError,
  overlayMinimized,
  onExpandOverlay,
  onMinimizeOverlay,
  onCancel,
  onRetryLocalEngine,
  onOpenSettings,
  onResetDailyUsage,
}: BuildProgressLogProps) {
  const [tickNow, setTickNow] = useState<number>(() => Date.now());
  const [expanded, setExpanded] = useState(false);
  const logContainerRef = useRef<HTMLDivElement | null>(null);
  const thoughtRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isGenerating || !startedAt) return;
    const id = setInterval(() => {
      setTickNow(Date.now());
    }, 120);
    return () => clearInterval(id);
  }, [isGenerating, startedAt]);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs.length, expanded]);

  useEffect(() => {
    if (thoughtRef.current) {
      thoughtRef.current.scrollTop = thoughtRef.current.scrollHeight;
    }
  }, [thoughtText]);

  const elapsedMs = isGenerating
    ? startedAt
      ? Math.max(0, tickNow - startedAt)
      : 0
    : durationMs ?? (logs[logs.length - 1]?.elapsedMs ?? 0);

  const hasRepairStage = logs.some((l) => l.stage === "ai_repair");
  const visibleStages = STAGE_ORDER.filter(
    (s) => s.id !== "ai_repair" || hasRepairStage
  );
  const latestStage = logs[logs.length - 1]?.stage ?? "prepare";
  const normalizedLatest =
    latestStage === "schema_parse" ? "ai_stream" : latestStage;
  const activeStageIdx = Math.max(
    0,
    visibleStages.findIndex((s) => s.id === normalizedLatest)
  );

  // ============================================================================
  // OVERLAY VARIANT (Shown over the 3D Workspace while actively generating)
  // ============================================================================
  if (variant === "overlay") {
    if (!isGenerating) return null;
    const usage = liveUsage;

    return (
      <div
        id="build-progress-overlay"
        className="no-print absolute inset-0 z-30 flex items-center justify-center bg-[#EFECE5]/75 p-4 backdrop-blur-[2px]"
      >
        <div className="w-full max-w-xl rounded-2xl border border-[#E4DFD5] bg-white shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[#E4DFD5] bg-[#FAF8F4] px-4 py-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#B45309]/10 text-[#B45309]">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-[#1C1917]">
                    Generating Parametric Blueprint
                  </h3>
                  <span className="rounded bg-white border border-[#E4DFD5] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#57534E]">
                    {engineLabel}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[#78716C]">
                  Elapsed {formatStopwatch(elapsedMs)} · Live pipeline log
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onMinimizeOverlay && (
                <button
                  id="minimize-build-overlay-btn"
                  type="button"
                  onClick={onMinimizeOverlay}
                  title="Minimize to inspect 3D scene"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#F5F2EB]"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Minimize</span>
                </button>
              )}
              <button
                id="cancel-build-overlay-btn"
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 transition hover:bg-red-100"
              >
                <Square className="h-3 w-3 fill-current" />
                Cancel Build
              </button>
            </div>
          </div>

          {/* Stage Pipeline Rail */}
          <div className="border-b border-[#EFECE4] bg-white px-4 py-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {visibleStages.map((st, idx) => {
                const isDone = idx < activeStageIdx;
                const isCurrent = idx === activeStageIdx;
                return (
                  <React.Fragment key={st.id}>
                    <div
                      className={`flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-mono text-[10px] font-semibold ${
                        isCurrent
                          ? "bg-[#FEF3C7] text-[#92400E] border border-amber-300"
                          : isDone
                          ? "bg-[#DCFCE7] text-[#15803D]"
                          : "bg-[#FAF8F4] text-[#A8A29E]"
                      }`}
                    >
                      {isCurrent && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#B45309] animate-pulse" />
                      )}
                      {st.label}
                    </div>
                    {idx < visibleStages.length - 1 && (
                      <span className="text-[10px] text-[#D6CFC2]">→</span>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {/* Live Metrics & Token Usage Strip */}
          {(metrics || usage) && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] bg-[#FAF8F4]/70 px-4 py-2 font-mono text-[11px] text-[#57534E]">
              <div className="flex items-center gap-3">
                {metrics && (
                  <>
                    <span>
                      Materials:{" "}
                      <strong className="text-[#1C1917]">
                        {metrics.detectedMaterials}
                      </strong>
                    </span>
                    <span>
                      Parts:{" "}
                      <strong className="text-[#1C1917]">
                        {metrics.detectedParts}
                      </strong>
                    </span>
                    <span>
                      Joints:{" "}
                      <strong className="text-[#1C1917]">
                        {metrics.detectedConnections}
                      </strong>
                    </span>
                    <span>
                      JSON:{" "}
                      <strong className="text-[#1C1917]">
                        {(metrics.charsReceived / 1024).toFixed(1)} KB
                      </strong>
                    </span>
                  </>
                )}
              </div>
              {usage && usage.totalTokens > 0 && (
                <div className="flex items-center gap-2 text-[#92400E]">
                  <Zap className="h-3 w-3" />
                  <span>
                    {formatTokenCount(usage.totalTokens)} tok (In{" "}
                    {formatTokenCount(usage.promptTokens)} · Think{" "}
                    {formatTokenCount(usage.thoughtsTokens)} · Out{" "}
                    {formatTokenCount(usage.outputTokens)})
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Live Thought Summary Preview */}
          {thoughtText.trim().length > 0 && (
            <div className="border-b border-[#EFECE4] bg-[#FCFBF8] px-4 py-2.5">
              <p className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                <Sparkles className="h-3 w-3" /> Model Reasoning Stream
              </p>
              <div
                ref={thoughtRef}
                className="max-h-16 overflow-y-auto font-mono text-[11px] leading-relaxed text-[#57534E] whitespace-pre-wrap"
              >
                {thoughtText.slice(-650)}
              </div>
            </div>
          )}

          {/* Scrollable Timestamped Build Log */}
          <div
            ref={logContainerRef}
            className="max-h-60 overflow-y-auto p-4 space-y-2 bg-white"
          >
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-2.5 text-xs"
              >
                <span className="w-12 shrink-0 pt-0.5 text-right font-mono text-[10px] text-[#78716C]">
                  {formatOffset(entry.elapsedMs)}
                </span>
                <StageStatusIcon
                  status={entry.status}
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[#1C1917] leading-snug">
                    {entry.title}
                  </p>
                  {entry.detail && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#78716C]">
                      {entry.detail}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // COMPACT SIDEBAR VARIANT (Progress status, Quota Exhausted Banner & Usage)
  // ============================================================================
  const activeEntry = logs[logs.length - 1];
  const isQuotaError =
    lastError?.code === "quota_exhausted" ||
    lastError?.code === "rate_limited" ||
    Boolean(dailyUsage.quotaExhaustedAt);
  const quotaMessage =
    lastError?.code === "quota_exhausted" || lastError?.code === "rate_limited"
      ? lastError.message
      : dailyUsage.quotaMessage ||
        "Free-tier Gemini token quota has been exhausted for this key.";
  const displayUsage = isGenerating ? liveUsage : lastBuildUsage;

  return (
    <div className="space-y-2.5">
      {/* Live Building Status in Sidebar */}
      {isGenerating && (
        <div
          id="sidebar-build-active"
          className="rounded-xl border border-[#B45309]/40 bg-amber-50/70 p-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#B45309]" />
              <span className="truncate text-xs font-semibold text-[#92400E]">
                {activeEntry?.title ?? "Building blueprint..."}
              </span>
            </div>
            <span className="shrink-0 font-mono text-[11px] font-semibold text-[#92400E]">
              {formatStopwatch(elapsedMs)}
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2">
            {overlayMinimized && onExpandOverlay ? (
              <button
                type="button"
                onClick={onExpandOverlay}
                className="text-[11px] font-semibold text-[#B45309] hover:underline"
              >
                Show Build Console
              </button>
            ) : (
              <span className="font-mono text-[10px] text-[#78350F]">
                {engineLabel}
              </span>
            )}
            <button
              id="cancel-build-sidebar-btn"
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-50"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Free-Tier Token Quota Exhausted / Rate Limit Alert */}
      {!isGenerating && isQuotaError && (
        <div
          id="quota-exhausted-banner"
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50/90 p-3 space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div className="min-w-0 flex-1">
              <h3 className="text-xs font-bold text-red-950">
                {lastError?.code === "rate_limited"
                  ? "Gemini API Rate Limit Reached"
                  : "Free-Tier Gemini Token Quota Exhausted"}
              </h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-red-900">
                {quotaMessage}
              </p>
              {lastError?.retryAfterSec && (
                <p className="mt-1 font-mono text-[10px] font-semibold text-red-800">
                  Suggested wait: ~{lastError.retryAfterSec}s
                </p>
              )}
              {dailyUsage.totalTokens > 0 && (
                <p className="mt-1 font-mono text-[10px] text-red-800">
                  Logged today before exhaustion:{" "}
                  {formatTokenCount(dailyUsage.totalTokens)} tokens (
                  {dailyUsage.apiCalls} calls)
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {onRetryLocalEngine && (
              <button
                id="retry-local-engine-btn"
                type="button"
                onClick={onRetryLocalEngine}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#373330]"
              >
                <Cpu className="h-3 w-3 text-[#F59E0B]" />
                Run Offline (Local Parametric)
              </button>
            )}
            {onOpenSettings && (
              <button
                id="quota-open-settings-btn"
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-red-900 hover:bg-red-100/60"
              >
                <KeyRound className="h-3 w-3" />
                API Key / Settings
              </button>
            )}
          </div>
        </div>
      )}

      {/* Non-quota API Error Alert (503 busy banner is rendered cleanly in PromptSidebar) */}
      {!isGenerating &&
        lastError &&
        lastError.code !== "cancelled" &&
        lastError.code !== "quota_exhausted" &&
        lastError.code !== "rate_limited" &&
        lastError.code !== "service_unavailable" &&
        lastError.status !== 503 && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-[11px] text-red-900 flex items-start gap-2"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Build Failed</p>
              <p className="mt-0.5 leading-relaxed">{lastError.message}</p>
            </div>
          </div>
        )}

      {/* Collapsible Last Build Log */}
      {!isGenerating && logs.length > 0 && (
        <div className="rounded-xl border border-[#E4DFD5] bg-white overflow-hidden">
          <button
            id="last-build-log-toggle"
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#FAF8F4]"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="h-3.5 w-3.5 shrink-0 text-[#B45309]" />
              <span className="truncate text-xs font-semibold text-[#1C1917]">
                Last Build Log
              </span>
              <span className="font-mono text-[10px] text-[#78716C]">
                {(elapsedMs / 1000).toFixed(1)}s · {logs.length} steps
              </span>
            </div>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#78716C]" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78716C]" />
            )}
          </button>

          {expanded && (
            <div className="border-t border-[#EFECE4] bg-[#FCFBF8] p-2.5 space-y-2">
              {displayUsage && displayUsage.totalTokens > 0 && (
                <div className="rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 font-mono text-[10px] text-[#44403C]">
                  <div className="flex items-center justify-between font-semibold text-[#1C1917]">
                    <span>Build Tokens ({engineLabel})</span>
                    <span>{formatTokenCount(displayUsage.totalTokens)} tok</span>
                  </div>
                  <div className="mt-0.5 text-[#78716C]">
                    In {formatTokenCount(displayUsage.promptTokens)} · Think{" "}
                    {formatTokenCount(displayUsage.thoughtsTokens)} · Out{" "}
                    {formatTokenCount(displayUsage.outputTokens)}
                    {displayUsage.estimatedCostUsd !== undefined && (
                      <> · ~${displayUsage.estimatedCostUsd.toFixed(4)}</>
                    )}
                  </div>
                </div>
              )}

              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-start gap-1.5 text-[11px]"
                  >
                    <span className="w-10 shrink-0 pt-0.5 text-right font-mono text-[9px] text-[#78716C]">
                      {formatOffset(entry.elapsedMs)}
                    </span>
                    <StageStatusIcon
                      status={entry.status}
                      className="mt-0.5 h-3 w-3 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[#1C1917] leading-snug">
                        {entry.title}
                      </p>
                      {entry.detail && (
                        <p className="font-mono text-[9px] text-[#78716C]">
                          {entry.detail}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Always-Visible Daily Gemini Token Usage Meter */}
      <div
        id="token-usage-card"
        className="rounded-xl border border-[#E4DFD5] bg-white px-3 py-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#44403C]">
            <Zap className="h-3 w-3 text-[#B45309]" />
            Token Usage Today
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[11px] font-semibold text-[#1C1917]">
              {formatTokenCount(dailyUsage.totalTokens)} tok
            </span>
            {dailyUsage.totalTokens > 0 && onResetDailyUsage && (
              <button
                type="button"
                onClick={onResetDailyUsage}
                title="Reset local daily usage counter"
                className="rounded p-0.5 text-[#78716C] hover:bg-[#FAF8F4] hover:text-[#1C1917]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 font-mono text-[10px] text-[#78716C]">
          <span>
            In {formatTokenCount(dailyUsage.promptTokens)} · Think{" "}
            {formatTokenCount(dailyUsage.thoughtsTokens)} · Out{" "}
            {formatTokenCount(dailyUsage.outputTokens)}
          </span>
          <span>
            {dailyUsage.apiCalls} call{dailyUsage.apiCalls === 1 ? "" : "s"}
          </span>
        </div>
      </div>
    </div>
  );
}
