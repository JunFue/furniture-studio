"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  AlertTriangle,
  Box,
  CheckCircle2,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  ListChecks,
  Package,
  Save,
  Scissors,
  Settings,
} from "lucide-react";
import AssemblyGuide from "@/components/AssemblyGuide";
import BomView from "@/components/BomView";
import BuildProgressLog from "@/components/BuildProgressLog";
import CutListVisualizer from "@/components/CutListVisualizer";
import ProjectLibraryModal from "@/components/ProjectLibraryModal";
import PromptSidebar from "@/components/PromptSidebar";
import ReferencePiP from "@/components/ReferencePiP";
import SettingsModal from "@/components/SettingsModal";
import ValidationDrawer from "@/components/ValidationDrawer";
import type { ViewportActions } from "@/components/Viewport3D";
import { computeBOM } from "@/lib/bom";
import { optimizeCutList } from "@/lib/cutListOptimizer";
import {
  exportBlueprintJSON,
  exportBuildSheetPDF,
  exportCutListCSV,
} from "@/lib/exporters";
import { generateOrRefineLocalParametric } from "@/lib/parametricFallback";
import { getPresetBlueprint, PRESET_LIST } from "@/lib/presets";
import {
  emptyDailyUsage,
  getProjectRepository,
  loadDailyTokenUsage,
  loadStudioSettings,
  markDailyQuotaExhausted,
  recordDailyTokenUsage,
  resetDailyTokenUsage,
  saveStudioSettings,
  type StudioUserSettings,
} from "@/lib/storage";
import { validateBlueprint } from "@/lib/validator";
import {
  SERVICE_UNAVAILABLE_USER_MESSAGE,
  type BuildErrorInfo,
  type BuildLogEntry,
  type BuildLogStatus,
  type BuildStageId,
  type BuildStreamMetrics,
  type DailyTokenUsageRecord,
  type GenerateResultPayload,
  type GenerateStreamEvent,
  type TokenUsage,
} from "@/types/buildProgress";
import {
  formatDim,
  type BuildCategory,
  type FurnitureBlueprint,
  type OptimizerSettings,
  type PresetKey,
  type PromptHistoryItem,
  type ReferenceImageData,
  type SavedProject,
  type ScaleAnchor,
  type Unit,
} from "@/types/furniture";

const Viewport3D = dynamic(() => import("@/components/Viewport3D"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#EFECE5] text-xs font-medium text-[#57534E]">
      Initializing 3D Parametric Studio…
    </div>
  ),
});

type WorkspaceTab = "studio" | "cutlist" | "bom" | "assembly";

export default function FurnitureStudio() {
  const [selectedDomain, setSelectedDomain] = useState<BuildCategory | "all">("all");
  const [activePresetKey, setActivePresetKey] = useState<PresetKey | null>("bookshelf");
  const [blueprint, setBlueprint] = useState<FurnitureBlueprint>(() =>
    getPresetBlueprint("bookshelf")
  );
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);

  // Multimodal prompt & image state
  const [prompt, setPrompt] = useState("");
  const [mode, setMode] = useState<"generate" | "refine">("refine");
  const [referenceImage, setReferenceImage] = useState<ReferenceImageData | null>(null);
  const [scaleAnchor, setScaleAnchor] = useState<ScaleAnchor>({});
  const [isGenerating, setIsGenerating] = useState(false);
  const [history, setHistory] = useState<PromptHistoryItem[]>([]);

  // 3D Viewport controls
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [activeStep, setActiveStep] = useState<number | null>(null);
  const [xrayMode, setXrayMode] = useState(false);
  const [showJoinery, setShowJoinery] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [showEdgeBanding, setShowEdgeBanding] = useState(false);

  // Optimizer & BOM state
  const [optimizerSettings, setOptimizerSettings] = useState<OptimizerSettings>({
    kerfMm: 3.2,
    trimMm: 5,
    respectGrain: true,
  });
  const [priceOverrides, setPriceOverrides] = useState<Record<string, number>>({});

  // Drawers, modals, settings, notifications
  const [validationOpen, setValidationOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [studioSettings, setStudioSettings] = useState<StudioUserSettings>({
    customGeminiApiKey: "",
    preferLocalEngine: false,
  });
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState(false);
  const [geminiModel, setGeminiModel] = useState("gemini-4-hydrogen");

  // Streaming build progress log, token usage, quota state & cancellation
  const [buildLogs, setBuildLogs] = useState<BuildLogEntry[]>([]);
  const [buildMetrics, setBuildMetrics] = useState<BuildStreamMetrics | null>(null);
  const [buildThought, setBuildThought] = useState("");
  const [buildStartedAt, setBuildStartedAt] = useState<number | null>(null);
  const [buildDurationMs, setBuildDurationMs] = useState<number | null>(null);
  const [buildEngineLabel, setBuildEngineLabel] = useState("gemini-4-hydrogen");
  const [liveUsage, setLiveUsage] = useState<TokenUsage | null>(null);
  const [lastBuildUsage, setLastBuildUsage] = useState<TokenUsage | null>(null);
  const [dailyUsage, setDailyUsage] = useState<DailyTokenUsageRecord>(() =>
    emptyDailyUsage()
  );
  const [lastBuildError, setLastBuildError] = useState<BuildErrorInfo | null>(
    null
  );
  const [overlayMinimized, setOverlayMinimized] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    tone: "info" | "success" | "warning" | "error";
  } | null>(null);

  const viewportActionsRef = useRef<ViewportActions | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const buildStartedAtRef = useRef<number | null>(null);
  const lastSubmittedPromptRef = useRef<{
    prompt: string;
    mode: "generate" | "refine";
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: "info" | "success" | "warning" | "error" = "info") => {
      setToast({ message, tone });
    },
    []
  );

  const handleRegisterViewportActions = useCallback((actions: ViewportActions) => {
    viewportActionsRef.current = actions;
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Load saved projects, studio settings, daily token usage, and server Gemini status
  useEffect(() => {
    Promise.resolve().then(() => {
      setStudioSettings(loadStudioSettings());
      setDailyUsage(loadDailyTokenUsage());
    });
    getProjectRepository()
      .listProjects()
      .then(setSavedProjects)
      .catch(() => {});

    fetch("/api/generate")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.geminiConfigured === "boolean") {
          setServerGeminiConfigured(data.geminiConfigured);
        }
        if (typeof data.model === "string") {
          setGeminiModel(data.model);
        }
      })
      .catch(() => {});
  }, []);

  // Deterministic structural validation, cut-list optimization, and BOM
  const validation = useMemo(() => validateBlueprint(blueprint), [blueprint]);
  const cutResult = useMemo(
    () => optimizeCutList(blueprint, optimizerSettings),
    [blueprint, optimizerSettings]
  );
  const bom = useMemo(
    () => computeBOM(blueprint, cutResult, priceOverrides),
    [blueprint, cutResult, priceOverrides]
  );

  const geminiAvailable =
    !studioSettings.preferLocalEngine &&
    (serverGeminiConfigured || studioSettings.customGeminiApiKey.trim().length > 0);

  const handleSelectPreset = (key: PresetKey) => {
    const next = getPresetBlueprint(key);
    const entry = PRESET_LIST.find((p) => p.key === key);
    setBlueprint(next);
    setActivePresetKey(key);
    setActiveProjectId(null);
    setSelectedPartId(null);
    setActiveStep(null);
    setExplodeFactor(0);
    setPriceOverrides({});
    setMode("refine");
    setHistory((prev) => [
      {
        id: `hist-${Date.now()}`,
        timestamp: new Date().toISOString(),
        mode: "preset",
        prompt: `Loaded ${entry?.shortLabel ?? key} preset`,
        hasImage: false,
        blueprintName: next.metadata.name,
        engine: "preset",
      },
      ...prev,
    ]);
    showToast(`Loaded "${next.metadata.name}" preset`, "info");
  };

  const handleUnitToggle = (nextUnit: Unit) => {
    setBlueprint((prev) => ({
      ...prev,
      metadata: {
        ...prev.metadata,
        units: nextUnit,
      },
    }));
  };

  const appendBuildLog = useCallback(
    (
      stage: BuildStageId,
      status: BuildLogStatus,
      title: string,
      detail?: string
    ) => {
      const now = Date.now();
      const started = buildStartedAtRef.current ?? now;
      setBuildLogs((prev) => {
        const finalized = prev.map((entry) =>
          entry.status === "running"
            ? { ...entry, status: "done" as BuildLogStatus }
            : entry
        );
        return [
          ...finalized,
          {
            id: `log-${now}-${Math.random().toString(36).slice(2, 6)}`,
            timestampMs: now,
            elapsedMs: Math.max(0, now - started),
            stage,
            status,
            title,
            detail,
          },
        ];
      });
    },
    []
  );

  const handleCancelBuild = useCallback(() => {
    const controller = abortControllerRef.current;
    if (!controller) return;
    abortControllerRef.current = null;
    controller.abort();

    const now = Date.now();
    const started = buildStartedAtRef.current ?? now;
    setBuildDurationMs(Math.max(0, now - started));
    setIsGenerating(false);
    setOverlayMinimized(false);
    setLastBuildError({
      code: "cancelled",
      message: "Build cancelled by user.",
    });

    setBuildLogs((prev) => {
      const stopped = prev.map((entry) =>
        entry.status === "running"
          ? { ...entry, status: "warning" as BuildLogStatus }
          : entry
      );
      return [
        ...stopped,
        {
          id: `log-cancel-${now}`,
          timestampMs: now,
          elapsedMs: Math.max(0, now - started),
          stage: "finalize",
          status: "warning",
          title: "Build cancelled by user — previous design preserved",
        },
      ];
    });

    showToast("Build cancelled — kept previous design.", "info");
  }, [showToast]);

  const handleSubmitPrompt = async (
    overridePrompt?: string,
    overrideMode?: "generate" | "refine",
    options?: { forceLocal?: boolean }
  ) => {
    const activePrompt = (overridePrompt ?? prompt).trim();
    const activeMode = overrideMode ?? mode;
    if (!activePrompt && !referenceImage) return;

    const useLocalOnly =
      Boolean(options?.forceLocal) || studioSettings.preferLocalEngine;
    const cleanAnchor =
      scaleAnchor.widthMm || scaleAnchor.depthMm || scaleAnchor.heightMm
        ? scaleAnchor
        : undefined;

    lastSubmittedPromptRef.current = { prompt: activePrompt, mode: activeMode };

    // Abort any stray prior controller and initialize build console state
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const startTime = Date.now();
    buildStartedAtRef.current = startTime;
    setBuildStartedAt(startTime);
    setBuildDurationMs(null);
    setBuildLogs([]);
    setBuildMetrics(null);
    setBuildThought("");
    setLiveUsage(null);
    setLastBuildError(null);
    setOverlayMinimized(false);
    setBuildEngineLabel(
      useLocalOnly || !geminiAvailable ? "Local Parametric" : geminiModel
    );
    setIsGenerating(true);

    appendBuildLog(
      "prepare",
      "running",
      activeMode === "refine"
        ? "Preparing refinement prompt & current blueprint..."
        : "Preparing parametric blueprint request...",
      referenceImage ? "Multimodal reference image attached" : undefined
    );

    const applyBlueprintResult = (result: GenerateResultPayload) => {
      const nextBlueprint = result.blueprint;
      setBlueprint(nextBlueprint);
      setActivePresetKey(null);
      setSelectedPartId(null);
      setActiveStep(null);
      setMode("refine");
      if (!overridePrompt) setPrompt("");

      if (result.usage) {
        setLastBuildUsage(result.usage);
        setDailyUsage(recordDailyTokenUsage(result.usage));
      } else {
        setLastBuildUsage(null);
      }

      setHistory((prev) => [
        {
          id: `hist-${Date.now()}`,
          timestamp: new Date().toISOString(),
          mode: activeMode,
          prompt: activePrompt || "Generated from uploaded reference image",
          hasImage: Boolean(referenceImage),
          scaleAnchor: cleanAnchor,
          blueprintName: nextBlueprint.metadata.name,
          engine: result.engine,
          repaired: Boolean(result.repaired),
        },
        ...prev,
      ]);

      if (result.repaired) {
        showToast(
          `Blueprint built & auto-repaired ${result.initialErrorCount ?? 0} geometry issue(s).`,
          "success"
        );
      } else if ((result.validation?.summary?.errors ?? 0) > 0) {
        showToast(
          `Blueprint generated with ${result.validation.summary.errors} structural error(s) — check Validator.`,
          "warning"
        );
      } else if (result.engine === "local_parametric") {
        showToast(
          `Built "${nextBlueprint.metadata.name}" via Local Parametric Engine (0 errors).`,
          "success"
        );
      } else {
        const usedModelLabel = result.model || geminiModel;
        showToast(
          result.usedFallback
            ? `Built "${nextBlueprint.metadata.name}" via fallback model (${usedModelLabel}).`
            : `Built "${nextBlueprint.metadata.name}" via Gemini (${usedModelLabel}).`,
          "success"
        );
      }
    };

    const handleBuildError = (errInfo: BuildErrorInfo) => {
      if (errInfo.code === "cancelled" || controller.signal.aborted) return;

      const isServiceUnavailable =
        errInfo.code === "service_unavailable" || errInfo.status === 503;
      const normalizedErr: BuildErrorInfo = isServiceUnavailable
        ? {
            ...errInfo,
            code: "service_unavailable",
            status: 503,
            message: SERVICE_UNAVAILABLE_USER_MESSAGE,
          }
        : errInfo;

      setLastBuildError(normalizedErr);
      if (
        normalizedErr.code === "quota_exhausted" ||
        normalizedErr.code === "rate_limited"
      ) {
        setDailyUsage(markDailyQuotaExhausted(normalizedErr.message));
      }
      const logDetail = isServiceUnavailable
        ? "Temporary 503 high-demand spike after automatic retries & model fallback"
        : normalizedErr.details;
      appendBuildLog("finalize", "error", normalizedErr.message, logDetail);
      showToast(
        normalizedErr.message,
        normalizedErr.code === "quota_exhausted" ||
          normalizedErr.code === "rate_limited" ||
          isServiceUnavailable
          ? "warning"
          : "error"
      );
    };

    const sleepTick = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        controller.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });

    const runLocalEngineStaged = async () => {
      setBuildEngineLabel("Local Parametric");
      if (controller.signal.aborted) return;

      appendBuildLog(
        "ai_stream",
        "running",
        "Computing deterministic 3D part geometry & connection layout..."
      );
      await sleepTick(35);
      if (controller.signal.aborted) return;

      const categoryHint = selectedDomain === "all" ? undefined : selectedDomain;

      const next = generateOrRefineLocalParametric({
        prompt: activePrompt,
        mode: activeMode,
        currentBlueprint: activeMode === "refine" ? blueprint : undefined,
        hasImage: Boolean(referenceImage),
        scaleAnchor: cleanAnchor,
        categoryHint,
      });

      setBuildMetrics({
        charsReceived: JSON.stringify(next).length,
        detectedMaterials: next.materials.length,
        detectedParts: next.parts.length,
        detectedConnections: next.connections.length,
        detectedSteps: next.assemblySteps.length,
        currentSection: "assemblySteps",
      });

      appendBuildLog(
        "schema_parse",
        "done",
        `Built ${next.parts.length} parts, ${next.materials.length} stock materials & ${next.connections.length} joints`
      );

      appendBuildLog(
        "validate",
        "running",
        "Running AABB collision, grounding & span checks..."
      );
      await sleepTick(35);
      if (controller.signal.aborted) return;

      const val = validateBlueprint(next);
      appendBuildLog(
        "validate",
        val.summary.errors > 0 ? "warning" : "done",
        `Structural checks passed (${val.summary.groundedPartCount}/${val.summary.totalPartCount} grounded, ${val.summary.warnings} warnings)`
      );

      appendBuildLog(
        "finalize",
        "done",
        `Ready: ${next.metadata.name} (${next.metadata.overallWidthMm}×${next.metadata.overallDepthMm}×${next.metadata.overallHeightMm} mm)`
      );

      applyBlueprintResult({
        blueprint: next,
        validation: val,
        repaired: false,
        initialErrorCount: 0,
        engine: "local_parametric",
        model: "local-parametric",
      });
    };

    try {
      if (useLocalOnly) {
        await runLocalEngineStaged();
        return;
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson, application/json",
      };
      if (studioSettings.customGeminiApiKey.trim()) {
        headers["x-gemini-api-key"] = studioSettings.customGeminiApiKey.trim();
      }

      let res: Response;
      try {
        res = await fetch("/api/generate", {
          method: "POST",
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            prompt: activePrompt,
            mode: activeMode,
            currentBlueprint: activeMode === "refine" ? blueprint : undefined,
            imageDataUrl: referenceImage?.dataUrl,
            scaleAnchor: cleanAnchor,
            categoryHint: selectedDomain === "all" ? undefined : selectedDomain,
            forceLocal: false,
            stream: true,
          }),
        });
      } catch (networkErr) {
        if (controller.signal.aborted) return;
        if (!geminiAvailable) {
          appendBuildLog(
            "prepare",
            "info",
            "Switched to in-browser Local Parametric Engine"
          );
          await runLocalEngineStaged();
          return;
        }
        throw networkErr;
      }

      const contentType = res.headers.get("content-type") || "";

      // Live NDJSON Streaming Path
      if (contentType.includes("application/x-ndjson") && res.body) {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let receivedTerminal = false;

        const dispatchEvent = (evt: GenerateStreamEvent) => {
          if (controller.signal.aborted) return;
          if (evt.type === "log") {
            appendBuildLog(evt.stage, evt.status, evt.title, evt.detail);
          } else if (evt.type === "thought") {
            setBuildThought((prev) => prev + evt.text);
          } else if (evt.type === "metrics") {
            setBuildMetrics(evt.metrics);
          } else if (evt.type === "usage") {
            setLiveUsage(evt.usage);
          } else if (evt.type === "result") {
            receivedTerminal = true;
            if (evt.payload.model) {
              setBuildEngineLabel(evt.payload.model);
            }
            applyBlueprintResult(evt.payload);
          } else if (evt.type === "error") {
            receivedTerminal = true;
            handleBuildError(evt.error);
          }
        };

        while (true) {
          if (controller.signal.aborted) {
            await reader.cancel().catch(() => {});
            return;
          }
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            try {
              dispatchEvent(JSON.parse(trimmed) as GenerateStreamEvent);
            } catch {
              // Ignore malformed partial line
            }
          }
        }

        if (buffer.trim()) {
          try {
            dispatchEvent(JSON.parse(buffer.trim()) as GenerateStreamEvent);
          } catch {
            // Ignore trailing incomplete chunk
          }
        }

        if (!receivedTerminal && !controller.signal.aborted) {
          handleBuildError({
            code: "api_error",
            message: "Generation stream ended unexpectedly before finishing.",
          });
        }
        return;
      }

      // Fallback non-streaming JSON or proxy response
      const rawText = await res.text();
      if (controller.signal.aborted) return;

      let data: Record<string, unknown> | null = null;
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        data = null;
      }

      if (!data) {
        if (res.status === 503) {
          handleBuildError({
            code: "service_unavailable",
            status: 503,
            message: SERVICE_UNAVAILABLE_USER_MESSAGE,
          });
          return;
        }
        if (!geminiAvailable) {
          appendBuildLog(
            "prepare",
            "info",
            "Switched to in-browser Local Parametric Engine"
          );
          await runLocalEngineStaged();
          return;
        }
        handleBuildError({
          code: "api_error",
          status: res.status,
          message: `Unexpected non-JSON server response (${res.status}): ${rawText.slice(0, 120)}`,
        });
        return;
      }

      if (!res.ok) {
        const errInfo = data.errorInfo as BuildErrorInfo | undefined;
        handleBuildError(
          errInfo ??
            (res.status === 503
              ? {
                  code: "service_unavailable",
                  status: 503,
                  message: SERVICE_UNAVAILABLE_USER_MESSAGE,
                }
              : {
                  code: res.status === 429 ? "quota_exhausted" : "api_error",
                  status: res.status,
                  message:
                    typeof data.error === "string"
                      ? data.error
                      : "Blueprint generation failed",
                })
        );
        return;
      }

      const payload = data as unknown as GenerateResultPayload;
      if (payload.model) {
        setBuildEngineLabel(payload.model);
      }
      appendBuildLog(
        "finalize",
        "done",
        `Ready: ${payload.blueprint.metadata.name}`
      );
      applyBlueprintResult(payload);
    } catch (err) {
      if (controller.signal.aborted) return;
      const message =
        err instanceof Error ? err.message : "Failed to generate blueprint.";
      const lower = message.toLowerCase();
      if (
        lower.includes("503") ||
        lower.includes("unavailable") ||
        lower.includes("high demand")
      ) {
        handleBuildError({
          code: "service_unavailable",
          status: 503,
          message: SERVICE_UNAVAILABLE_USER_MESSAGE,
        });
      } else {
        handleBuildError({
          code: lower.includes("quota") ? "quota_exhausted" : "api_error",
          message,
        });
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setBuildDurationMs(Date.now() - startTime);
        setIsGenerating(false);
      }
    }
  };

  const handleQuickSave = async (customName?: string) => {
    const repo = getProjectRepository();
    const now = new Date().toISOString();
    const id = activeProjectId || `proj-${Date.now()}`;
    const name = customName || blueprint.metadata.name;
    const saved = await repo.saveProject({
      id,
      name,
      createdAt: now,
      updatedAt: now,
      blueprint,
      referenceImageDataUrl: referenceImage?.dataUrl,
      scaleAnchor,
      history,
    });
    setActiveProjectId(saved.id);
    const list = await repo.listProjects();
    setSavedProjects(list);
    showToast(`Saved "${saved.name}" to browser library.`, "success");
  };

  const handleLoadProject = (proj: SavedProject) => {
    setBlueprint(proj.blueprint);
    setActiveProjectId(proj.id);
    setActivePresetKey(null);
    setSelectedPartId(null);
    setActiveStep(null);
    setExplodeFactor(0);
    setScaleAnchor(proj.scaleAnchor ?? {});
    setHistory(proj.history ?? []);
    if (proj.referenceImageDataUrl) {
      setReferenceImage({
        dataUrl: proj.referenceImageDataUrl,
        mimeType: "image/jpeg",
        fileName: `${proj.name}-ref.jpg`,
        width: 800,
        height: 600,
        originalSizeKb: 120,
        compressedSizeKb: 120,
      });
    } else {
      setReferenceImage(null);
    }
    showToast(`Loaded "${proj.name}".`, "info");
  };

  const handleDeleteProject = async (id: string) => {
    const repo = getProjectRepository();
    await repo.deleteProject(id);
    const list = await repo.listProjects();
    setSavedProjects(list);
    if (activeProjectId === id) setActiveProjectId(null);
  };

  const handleExportPdf = () => {
    const snapshot = viewportActionsRef.current?.captureSnapshot() ?? undefined;
    exportBuildSheetPDF(blueprint, cutResult, bom, validation, snapshot);
    showToast("Exported printable PDF build sheet.", "success");
  };

  const stepNumbers = useMemo(
    () =>
      [...blueprint.assemblySteps]
        .map((s) => s.stepNumber)
        .sort((a, b) => a - b),
    [blueprint.assemblySteps]
  );

  const unit = blueprint.metadata.units;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#F7F5F0] text-[#1C1917]">
      {/* Studio Header Bar */}
      <header className="no-print flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[#E4DFD5] bg-white px-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1C1917] text-[#F7F5F0]">
            <Compass className="h-4.5 w-4.5 text-[#F59E0B]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold tracking-tight text-[#1C1917]">
                JoineryLab
              </h1>
              <span className="hidden sm:inline-block rounded bg-[#FAF8F4] border border-[#E4DFD5] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#57534E]">
                Universal 3D Builder
              </span>
            </div>
            <p className="truncate text-[11px] text-[#78716C]">
              {blueprint.metadata.name} ·{" "}
              <span className="font-mono">
                {formatDim(blueprint.metadata.overallWidthMm, unit)} ×{" "}
                {formatDim(blueprint.metadata.overallDepthMm, unit)} ×{" "}
                {formatDim(blueprint.metadata.overallHeightMm, unit)}
              </span>
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Unit Switch */}
          <div className="hidden md:inline-flex rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-0.5">
            {(["mm", "cm", "m", "in", "ft"] as const).map((u) => (
              <button
                key={u}
                id={`unit-toggle-${u}`}
                type="button"
                onClick={() => handleUnitToggle(u)}
                className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition ${
                  unit === u
                    ? "bg-white text-[#1C1917] shadow-2xs"
                    : "text-[#78716C] hover:text-[#1C1917]"
                }`}
              >
                {u}
              </button>
            ))}
          </div>

          {/* Validator Status Badge */}
          <button
            id="validation-status-btn"
            type="button"
            onClick={() => setValidationOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              validation.summary.errors > 0
                ? "border-red-300 bg-red-50 text-red-800 hover:bg-red-100"
                : validation.summary.warnings > 0
                ? "border-amber-300 bg-amber-50 text-[#92400E] hover:bg-amber-100"
                : "border-emerald-300 bg-emerald-50 text-[#15803D] hover:bg-emerald-100"
            }`}
          >
            {validation.summary.errors > 0 ? (
              <AlertCircle className="h-3.5 w-3.5" />
            ) : validation.summary.warnings > 0 ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {validation.summary.errors > 0
                ? `${validation.summary.errors} Error(s)`
                : validation.summary.warnings > 0
                ? `${validation.summary.warnings} Warning(s)`
                : "Valid Geometry"}
            </span>
          </button>

          {/* Save & Library */}
          <button
            id="quick-save-btn"
            type="button"
            onClick={() => handleQuickSave()}
            title="Save project to browser LocalStorage"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#FAF8F4]"
          >
            <Save className="h-3.5 w-3.5 text-[#B45309]" />
            <span className="hidden xl:inline">Save</span>
          </button>

          <button
            id="open-library-btn"
            type="button"
            onClick={() => setLibraryOpen(true)}
            title="Open saved projects & import JSON"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#FAF8F4]"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Library</span>
          </button>

          {/* Exports */}
          <button
            id="export-csv-btn"
            type="button"
            onClick={() => {
              exportCutListCSV(blueprint, cutResult, bom);
              showToast("Exported cut-list & BOM CSV.", "success");
            }}
            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#FAF8F4]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#15803D]" />
            <span>CSV</span>
          </button>

          <button
            id="export-json-btn"
            type="button"
            onClick={() => {
              exportBlueprintJSON(blueprint);
              showToast("Exported parametric blueprint JSON.", "info");
            }}
            className="hidden lg:inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#FAF8F4]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>JSON</span>
          </button>

          <button
            id="export-pdf-btn"
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#373330]"
          >
            <FileText className="h-3.5 w-3.5 text-[#F59E0B]" />
            <span className="hidden sm:inline">PDF Build Sheet</span>
            <span className="sm:hidden">PDF</span>
          </button>

          <button
            id="open-settings-btn"
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="AI & Engine Settings"
            className="rounded-lg border border-[#E4DFD5] bg-white p-1.5 text-[#57534E] hover:bg-[#FAF8F4]"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-[360px_1fr]">
        {/* Left Multimodal Prompt & Inspector Sidebar */}
        <div className="h-[44vh] shrink-0 overflow-hidden lg:h-full">
          <PromptSidebar
            blueprint={blueprint}
            activePresetKey={activePresetKey}
            onSelectPreset={handleSelectPreset}
            selectedDomain={selectedDomain}
            onSelectDomain={setSelectedDomain}
            prompt={prompt}
            onPromptChange={setPrompt}
            mode={mode}
            onModeChange={setMode}
            referenceImage={referenceImage}
            onReferenceImageChange={setReferenceImage}
            scaleAnchor={scaleAnchor}
            onScaleAnchorChange={setScaleAnchor}
            isGenerating={isGenerating}
            onSubmitPrompt={() => handleSubmitPrompt()}
            onRetryGenerate={() => {
              if (prompt.trim() || referenceImage) {
                handleSubmitPrompt();
              } else if (lastSubmittedPromptRef.current) {
                handleSubmitPrompt(
                  lastSubmittedPromptRef.current.prompt,
                  lastSubmittedPromptRef.current.mode
                );
              }
            }}
            onCancelBuild={handleCancelBuild}
            selectedPartId={selectedPartId}
            onSelectPart={setSelectedPartId}
            onFocusPoint={(pt, span) => viewportActionsRef.current?.focusPoint(pt, span)}
            history={history}
            geminiAvailable={geminiAvailable}
            buildLogs={buildLogs}
            buildMetrics={buildMetrics}
            buildThought={buildThought}
            buildStartedAt={buildStartedAt}
            buildDurationMs={buildDurationMs}
            buildEngineLabel={buildEngineLabel}
            liveUsage={liveUsage}
            lastBuildUsage={lastBuildUsage}
            dailyUsage={dailyUsage}
            lastBuildError={lastBuildError}
            overlayMinimized={overlayMinimized}
            onExpandOverlay={() => setOverlayMinimized(false)}
            onRetryLocalEngine={() => {
              const last = lastSubmittedPromptRef.current;
              const fallbackPrompt =
                last?.prompt ||
                prompt.trim() ||
                "Improve current proportions and joinery";
              const fallbackMode = last?.mode ?? mode;
              handleSubmitPrompt(fallbackPrompt, fallbackMode, {
                forceLocal: true,
              });
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onResetDailyUsage={() => {
              setDailyUsage(resetDailyTokenUsage());
              setLastBuildError(null);
              showToast("Reset daily token usage counter.", "info");
            }}
          />
        </div>

        {/* Right Studio Workspace */}
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Workspace Tabs + Step Scrubber */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E4DFD5] bg-[#FAF8F4] px-4 py-2">
            <nav className="flex items-center gap-1" aria-label="Workspace Views">
              {(
                [
                  { id: "studio", label: "3D Studio", Icon: Box },
                  {
                    id: "cutlist",
                    label: `Cut-List (${cutResult.totalSheets}S / ${cutResult.totalLinearBars}B${
                      cutResult.bulkByMaterial.length > 0
                        ? ` / ${cutResult.bulkByMaterial.length}M`
                        : ""
                    })`,
                    Icon: Scissors,
                  },
                  {
                    id: "bom",
                    label: `BOM ($${bom.estimatedTotalCost.toFixed(0)})`,
                    Icon: Package,
                  },
                  {
                    id: "assembly",
                    label: `Assembly (${blueprint.assemblySteps.length})`,
                    Icon: ListChecks,
                  },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    id={`tab-${id}`}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-[#1C1917] shadow-2xs border border-[#E4DFD5]"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    <Icon
                      className={`h-3.5 w-3.5 ${
                        active ? "text-[#B45309]" : "text-[#78716C]"
                      }`}
                    />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Step-by-step scrubber in 3D view */}
            {activeTab === "studio" && (
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-medium text-[#78716C] mr-1">
                  Build Step:
                </span>
                <button
                  type="button"
                  onClick={() => setActiveStep(null)}
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium transition ${
                    activeStep === null
                      ? "bg-[#1C1917] text-white"
                      : "bg-white border border-[#E4DFD5] text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  All
                </button>
                {stepNumbers.map((sn) => (
                  <button
                    key={sn}
                    type="button"
                    onClick={() => setActiveStep(sn)}
                    className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium transition ${
                      activeStep === sn
                        ? "bg-[#B45309] text-white"
                        : "bg-white border border-[#E4DFD5] text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    {sn}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Workspace Pane */}
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div
              className={`absolute inset-0 ${
                activeTab === "studio"
                  ? "z-10 opacity-100 pointer-events-auto"
                  : "z-0 opacity-0 pointer-events-none"
              }`}
              aria-hidden={activeTab !== "studio"}
            >
              <Viewport3D
                blueprint={blueprint}
                validation={validation}
                selectedPartId={selectedPartId}
                onSelectPart={setSelectedPartId}
                explodeFactor={explodeFactor}
                activeStep={activeStep}
                xrayMode={xrayMode}
                showJoinery={showJoinery}
                showDimensions={showDimensions}
                showEdgeBanding={showEdgeBanding}
                isVisible={activeTab === "studio"}
                onToggleXray={() => setXrayMode((v) => !v)}
                onToggleJoinery={() => setShowJoinery((v) => !v)}
                onToggleDimensions={() => setShowDimensions((v) => !v)}
                onToggleEdgeBanding={() => setShowEdgeBanding((v) => !v)}
                onExplodeChange={setExplodeFactor}
                onRegisterActions={handleRegisterViewportActions}
              />
              {referenceImage && (
                <ReferencePiP
                  imageDataUrl={referenceImage.dataUrl}
                  fileName={referenceImage.fileName}
                  scaleAnchor={scaleAnchor}
                  inferredScaleNote={blueprint.metadata.inferredScaleNote}
                  onClear={() => setReferenceImage(null)}
                />
              )}
            </div>

            {isGenerating && !overlayMinimized && (
              <BuildProgressLog
                variant="overlay"
                isGenerating={isGenerating}
                logs={buildLogs}
                metrics={buildMetrics}
                thoughtText={buildThought}
                startedAt={buildStartedAt}
                durationMs={buildDurationMs}
                engineLabel={buildEngineLabel}
                liveUsage={liveUsage}
                lastBuildUsage={lastBuildUsage}
                dailyUsage={dailyUsage}
                lastError={lastBuildError}
                onMinimizeOverlay={() => setOverlayMinimized(true)}
                onCancel={handleCancelBuild}
              />
            )}

            {activeTab === "cutlist" && (
              <div className="relative z-20 h-full w-full bg-[#F7F5F0]">
                <CutListVisualizer
                  cutResult={cutResult}
                  settings={optimizerSettings}
                  onSettingsChange={setOptimizerSettings}
                  unit={unit}
                  selectedPartId={selectedPartId}
                  onSelectPart={(pid) => setSelectedPartId(pid)}
                />
              </div>
            )}

            {activeTab === "bom" && (
              <div className="relative z-20 h-full w-full bg-[#F7F5F0]">
                <BomView
                  bom={bom}
                  unit={unit}
                  priceOverrides={priceOverrides}
                  onPriceChange={(matId, price) =>
                    setPriceOverrides((prev) => ({ ...prev, [matId]: price }))
                  }
                  selectedPartId={selectedPartId}
                  onSelectPart={(pid) => {
                    setSelectedPartId(pid);
                    setActiveTab("studio");
                  }}
                />
              </div>
            )}

            {activeTab === "assembly" && (
              <div className="relative z-20 h-full w-full bg-[#F7F5F0]">
                <AssemblyGuide
                  blueprint={blueprint}
                  activeStep={activeStep}
                  onPreviewStepIn3D={(step) => {
                    setActiveStep(step);
                    setActiveTab("studio");
                  }}
                  onSelectPartIn3D={(pid) => {
                    setSelectedPartId(pid);
                    setActiveTab("studio");
                  }}
                />
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Drawers & Modals */}
      <ValidationDrawer
        open={validationOpen}
        onClose={() => setValidationOpen(false)}
        validation={validation}
        onFocusPart={(pid) => {
          setSelectedPartId(pid);
          setActiveTab("studio");
        }}
        onAutoRepair={
          validation.summary.errors > 0
            ? () => {
                setValidationOpen(false);
                handleSubmitPrompt(
                  "Fix all structural geometry collisions, floating parts, and unsupported spans while preserving overall structural style and dimensions.",
                  "refine"
                );
              }
            : undefined
        }
        isRepairing={isGenerating}
      />

      <ProjectLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        projects={savedProjects}
        activeProjectId={activeProjectId}
        onSaveCurrentAs={(name) => handleQuickSave(name)}
        onLoadProject={handleLoadProject}
        onDeleteProject={handleDeleteProject}
        onImportBlueprint={(imported) => {
          setBlueprint(imported);
          setActivePresetKey(null);
          setActiveProjectId(null);
          setSelectedPartId(null);
          showToast(`Imported "${imported.metadata.name}".`, "success");
        }}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={studioSettings}
        serverGeminiConfigured={serverGeminiConfigured}
        geminiModel={geminiModel}
        onSave={(next) => {
          setStudioSettings(next);
          saveStudioSettings(next);
          setLastBuildError(null);
          showToast("Studio AI settings updated.", "success");
        }}
      />

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed top-16 right-4 z-50 max-w-sm rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-sm ${
            toast.tone === "error"
              ? "border-red-300 bg-red-50 text-red-900"
              : toast.tone === "warning"
              ? "border-amber-300 bg-amber-50 text-amber-950"
              : toast.tone === "success"
              ? "border-emerald-300 bg-emerald-50 text-emerald-950"
              : "border-[#E4DFD5] bg-white text-[#1C1917]"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
