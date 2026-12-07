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
  getProjectRepository,
  loadStudioSettings,
  saveStudioSettings,
  type StudioUserSettings,
} from "@/lib/storage";
import { validateBlueprint } from "@/lib/validator";
import {
  formatDim,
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
  const [toast, setToast] = useState<{
    message: string;
    tone: "info" | "success" | "warning" | "error";
  } | null>(null);

  const viewportActionsRef = useRef<ViewportActions | null>(null);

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

  // Load saved projects, studio settings, and server Gemini status
  useEffect(() => {
    Promise.resolve().then(() => {
      setStudioSettings(loadStudioSettings());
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

  const handleSubmitPrompt = async (overridePrompt?: string, overrideMode?: "generate" | "refine") => {
    const activePrompt = (overridePrompt ?? prompt).trim();
    const activeMode = overrideMode ?? mode;
    if (!activePrompt && !referenceImage) return;

    const cleanAnchor =
      scaleAnchor.widthMm || scaleAnchor.depthMm || scaleAnchor.heightMm
        ? scaleAnchor
        : undefined;

    const applyBlueprintResult = (result: {
      blueprint: FurnitureBlueprint;
      validationSummaryErrors?: number;
      engine: "gemini" | "local_parametric";
      repaired?: boolean;
      initialErrorCount?: number;
    }) => {
      const nextBlueprint = result.blueprint;
      setBlueprint(nextBlueprint);
      setActivePresetKey(null);
      setSelectedPartId(null);
      setActiveStep(null);
      setMode("refine");
      if (!overridePrompt) setPrompt("");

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
      } else if ((result.validationSummaryErrors ?? 0) > 0) {
        showToast(
          `Blueprint generated with ${result.validationSummaryErrors} structural error(s) — check Validator.`,
          "warning"
        );
      } else if (result.engine === "local_parametric") {
        showToast(
          `Built "${nextBlueprint.metadata.name}" via Local Parametric Engine (0 errors).`,
          "success"
        );
      } else {
        showToast(`Built "${nextBlueprint.metadata.name}" via Gemini AI.`, "success");
      }
    };

    const runLocalEngine = () => {
      const next = generateOrRefineLocalParametric({
        prompt: activePrompt,
        mode: activeMode,
        currentBlueprint: activeMode === "refine" ? blueprint : undefined,
        hasImage: Boolean(referenceImage),
        scaleAnchor: cleanAnchor,
      });
      const val = validateBlueprint(next);
      applyBlueprintResult({
        blueprint: next,
        validationSummaryErrors: val.summary.errors,
        engine: "local_parametric",
      });
    };

    setIsGenerating(true);
    try {
      if (studioSettings.preferLocalEngine) {
        runLocalEngine();
        return;
      }

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (studioSettings.customGeminiApiKey.trim()) {
        headers["x-gemini-api-key"] = studioSettings.customGeminiApiKey.trim();
      }

      let rawText = "";
      let resOk = false;
      let resStatus = 0;

      try {
        const res = await fetch("/api/generate", {
          method: "POST",
          headers,
          body: JSON.stringify({
            prompt: activePrompt,
            mode: activeMode,
            currentBlueprint: activeMode === "refine" ? blueprint : undefined,
            imageDataUrl: referenceImage?.dataUrl,
            scaleAnchor: cleanAnchor,
            forceLocal: false,
          }),
        });
        resOk = res.ok;
        resStatus = res.status;
        rawText = await res.text();
      } catch (networkErr) {
        if (!geminiAvailable) {
          runLocalEngine();
          return;
        }
        throw networkErr;
      }

      let data: Record<string, unknown> | null = null;
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        data = null;
      }

      if (!data) {
        if (!geminiAvailable) {
          runLocalEngine();
          return;
        }
        throw new Error(
          `Unexpected non-JSON server response (${resStatus}): ${rawText.slice(0, 120)}`
        );
      }

      if (!resOk) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "Blueprint generation failed"
        );
      }

      const valObj = data.validation as
        | { summary?: { errors?: number } }
        | undefined;

      applyBlueprintResult({
        blueprint: data.blueprint as FurnitureBlueprint,
        validationSummaryErrors: valObj?.summary?.errors ?? 0,
        engine:
          data.engine === "gemini" ? "gemini" : "local_parametric",
        repaired: Boolean(data.repaired),
        initialErrorCount:
          typeof data.initialErrorCount === "number"
            ? data.initialErrorCount
            : 0,
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to generate blueprint.",
        "error"
      );
    } finally {
      setIsGenerating(false);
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
                Parametric Studio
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
            {(["mm", "in"] as const).map((u) => (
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
            selectedPartId={selectedPartId}
            onSelectPart={setSelectedPartId}
            history={history}
            geminiAvailable={geminiAvailable}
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
                    label: `Cut-List (${cutResult.totalSheets}S / ${cutResult.totalLinearBars}B)`,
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
                  "Fix all structural geometry collisions, floating parts, and unsupported spans while preserving overall furniture style and dimensions.",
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
          showToast("Studio AI settings updated.", "success");
        }}
      />

      {/* Toast Banner */}
      {toast && (
        <div
          role="status"
          className={`no-print fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border px-4 py-2.5 text-xs font-medium shadow-lg backdrop-blur-sm ${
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
