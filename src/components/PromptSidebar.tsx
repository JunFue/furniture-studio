"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Focus,
  ImagePlus,
  Info,
  Layers,
  Loader2,
  RefreshCw,
  Ruler,
  Sparkles,
  Square,
  Trash2,
  Wand2,
} from "lucide-react";
import BuildProgressLog, {
  getActiveStageLabel,
} from "@/components/BuildProgressLog";
import { compressReferenceImage } from "@/lib/imageUtils";
import { PRESET_LIST } from "@/lib/presets";
import {
  SERVICE_UNAVAILABLE_USER_MESSAGE,
  type BuildErrorInfo,
  type BuildLogEntry,
  type BuildStreamMetrics,
  type DailyTokenUsageRecord,
  type TokenUsage,
} from "@/types/buildProgress";
import {
  formatDim,
  type BuildCategory,
  type FurnitureBlueprint,
  type PresetKey,
  type PromptHistoryItem,
  type ReferenceImageData,
  type ScaleAnchor,
  type Vec3,
} from "@/types/furniture";

interface PromptSidebarProps {
  blueprint: FurnitureBlueprint;
  activePresetKey: PresetKey | null;
  onSelectPreset: (key: PresetKey) => void;
  selectedDomain: BuildCategory | "all";
  onSelectDomain: (domain: BuildCategory | "all") => void;
  prompt: string;
  onPromptChange: (val: string) => void;
  mode: "generate" | "refine";
  onModeChange: (mode: "generate" | "refine") => void;
  referenceImage: ReferenceImageData | null;
  onReferenceImageChange: (img: ReferenceImageData | null) => void;
  scaleAnchor: ScaleAnchor;
  onScaleAnchorChange: (anchor: ScaleAnchor) => void;
  isGenerating: boolean;
  onSubmitPrompt: () => void;
  onRetryGenerate?: () => void;
  onCancelBuild: () => void;
  selectedPartId: string | null;
  onSelectPart: (id: string | null) => void;
  onFocusPoint?: (pointMm: Vec3, viewSpanMm?: number) => void;
  history: PromptHistoryItem[];
  geminiAvailable: boolean;
  buildLogs: BuildLogEntry[];
  buildMetrics: BuildStreamMetrics | null;
  buildThought: string;
  buildStartedAt: number | null;
  buildDurationMs: number | null;
  buildEngineLabel: string;
  liveUsage: TokenUsage | null;
  lastBuildUsage: TokenUsage | null;
  dailyUsage: DailyTokenUsageRecord;
  lastBuildError: BuildErrorInfo | null;
  overlayMinimized: boolean;
  onExpandOverlay: () => void;
  onRetryLocalEngine: () => void;
  onOpenSettings: () => void;
  onResetDailyUsage: () => void;
}

const DOMAIN_TABS: Array<{ key: BuildCategory | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "paper_craft", label: "Paper Craft" },
  { key: "steel_structure", label: "Steel Frame" },
  { key: "building", label: "Buildings" },
  { key: "furniture", label: "Furniture" },
];

const REFINE_CHIPS_BY_DOMAIN: Record<BuildCategory, string[]> = {
  furniture: [
    "Make it 30cm wider, add a middle divider, and switch to 12mm plywood",
    "Switch material to 18mm walnut plywood and add an extra shelf",
    "Make it 15cm taller with an open back",
  ],
  steel_structure: [
    "Switch knee & splice joints to riveted steel connections",
    "All hex bolts with washers & nuts across all gusset plates",
    "Add a bay & make it 8m wide by 12m deep",
  ],
  paper_craft: [
    "Scale to 22cm x 16cm footprint",
    "Make it 4cm taller in cardstock",
    "Convert to origami shoji paper lantern",
  ],
  building: [
    "Add a second floor to the structure",
    "Switch exterior walls to red brick masonry",
    "Resize footprint to 8m x 10m",
  ],
  general: [
    "Add an extra bay and reinforce connections with hex bolts & rivets",
    "Increase overall height by 20%",
  ],
};

const GENERATE_CHIPS_BY_DOMAIN: Record<BuildCategory | "all", string[]> = {
  all: [
    "3-bay 8m × 12m bolted & riveted steel frame hall",
    "A4 cardstock mini gable cottage model",
    "3-story modern glass & steel building 8m x 6m",
    "Minimalist 120cm wide oak record player cabinet with vinyl divider bays",
  ],
  paper_craft: [
    "A4 cardstock miniature gable cottage 20cm x 16cm",
    "Origami shoji paper desk lantern 12cm x 12cm x 22cm",
  ],
  steel_structure: [
    "3-bay 8m × 12m steel portal warehouse with hex bolts & rivets",
    "Riveted 6m × 10m structural steel truss workshop",
    "All bolted steel portal frame hangar 10m x 14m",
  ],
  building: [
    "6m × 8m red brick gable house with standing-seam roof",
    "3-story modern glass & steel pavilion 8m x 6m",
  ],
  furniture: [
    "Minimalist 120cm wide oak record player cabinet with vinyl divider bays",
    "160cm wide mid-century walnut TV console with 3 open media bays",
    "Compact 110cm birch studio desk with matte black steel tube legs",
  ],
  general: [
    "3-bay bolted steel frame pavilion 8m x 10m",
    "A4 cardstock miniature gable cottage",
  ],
};

export default function PromptSidebar({
  blueprint,
  activePresetKey,
  onSelectPreset,
  selectedDomain,
  onSelectDomain,
  prompt,
  onPromptChange,
  mode,
  onModeChange,
  referenceImage,
  onReferenceImageChange,
  scaleAnchor,
  onScaleAnchorChange,
  isGenerating,
  onSubmitPrompt,
  onRetryGenerate,
  onCancelBuild,
  selectedPartId,
  onSelectPart,
  onFocusPoint,
  history,
  geminiAvailable,
  buildLogs,
  buildMetrics,
  buildThought,
  buildStartedAt,
  buildDurationMs,
  buildEngineLabel,
  liveUsage,
  lastBuildUsage,
  dailyUsage,
  lastBuildError,
  overlayMinimized,
  onExpandOverlay,
  onRetryLocalEngine,
  onOpenSettings,
  onResetDailyUsage,
}: PromptSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const selectedPart =
    blueprint.parts.find((p) => p.id === selectedPartId) ?? null;
  const selectedPartMat = selectedPart
    ? blueprint.materials.find((m) => m.id === selectedPart.materialId)
    : undefined;
  const selectedPartConnections = selectedPart
    ? blueprint.connections.filter(
        (c) => c.partAId === selectedPart.id || c.partBId === selectedPart.id
      )
    : [];

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadError(null);
    try {
      const compressed = await compressReferenceImage(files[0]);
      onReferenceImageChange(compressed);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Failed to process image."
      );
    }
  };

  const handleAnchorInput = (
    field: keyof ScaleAnchor,
    raw: string
  ) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      const next = { ...scaleAnchor };
      delete next[field];
      onScaleAnchorChange(next);
      return;
    }
    const num = Number(trimmed);
    if (Number.isFinite(num) && num > 0) {
      onScaleAnchorChange({ ...scaleAnchor, [field]: Math.round(num) });
    }
  };

  const activeCategory: BuildCategory =
    selectedDomain !== "all"
      ? selectedDomain
      : blueprint.metadata.category ?? "furniture";
  const chips =
    mode === "refine"
      ? REFINE_CHIPS_BY_DOMAIN[blueprint.metadata.category ?? activeCategory] ??
        REFINE_CHIPS_BY_DOMAIN.furniture
      : GENERATE_CHIPS_BY_DOMAIN[selectedDomain];

  const visiblePresets =
    selectedDomain === "all"
      ? PRESET_LIST
      : PRESET_LIST.filter((p) => p.category === selectedDomain);

  return (
    <aside className="no-print flex h-full flex-col border-r border-[#E4DFD5] bg-[#FAF8F4]">
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Domain Filter + Quick-Start Presets */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              Build Domain &amp; Presets
            </h2>
            <span className="font-mono text-[10px] text-[#78716C]">
              {visiblePresets.length} Verified
            </span>
          </div>

          <div className="flex flex-wrap gap-1 mb-2.5">
            {DOMAIN_TABS.map((tab) => {
              const isSelected = selectedDomain === tab.key;
              return (
                <button
                  key={tab.key}
                  id={`domain-filter-${tab.key}`}
                  type="button"
                  onClick={() => onSelectDomain(tab.key)}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                    isSelected
                      ? "bg-[#1C1917] text-white"
                      : "border border-[#E4DFD5] bg-white text-[#57534E] hover:border-[#C9C1B4] hover:text-[#1C1917]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {visiblePresets.map((preset) => {
              const active = activePresetKey === preset.key;
              return (
                <button
                  key={preset.key}
                  id={`preset-btn-${preset.key}`}
                  type="button"
                  onClick={() => onSelectPreset(preset.key)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-[#B45309] bg-[#B45309]/10 text-[#1C1917]"
                      : "border-[#E4DFD5] bg-white text-[#44403C] hover:border-[#C9C1B4] hover:bg-[#FCFBF8]"
                  }`}
                >
                  <div className="text-xs font-semibold leading-tight">
                    {preset.shortLabel}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-[#78716C]">
                    {preset.tagline.split("·")[0].trim()}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Reference Image Upload + Scale Anchors */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              Reference Image &amp; Scale
            </h2>
            <span className="text-[10px] text-[#78716C]">
              JPG · PNG · WEBP ≤ 5MB
            </span>
          </div>

          <input
            ref={fileInputRef}
            id="reference-image-input"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handleFiles(e.target.files)}
          />

          {!referenceImage ? (
            <div
              id="image-dropzone"
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFiles(e.dataTransfer.files);
              }}
              className={`cursor-pointer rounded-xl border border-dashed p-3.5 text-center transition ${
                dragOver
                  ? "border-[#B45309] bg-[#B45309]/10"
                  : "border-[#D6CFC2] bg-white hover:border-[#B45309]/60"
              }`}
            >
              <ImagePlus className="mx-auto h-5 w-5 text-[#B45309]" />
              <p className="mt-1.5 text-xs font-medium text-[#1C1917]">
                Drop reference photo, sketch, or plan
              </p>
              <p className="mt-0.5 text-[11px] text-[#78716C]">
                Client-compressed before sending · Optional
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E4DFD5] bg-white p-2.5">
              <div className="flex items-start gap-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={referenceImage.dataUrl}
                  alt={referenceImage.fileName}
                  className="h-14 w-14 shrink-0 rounded-lg border border-[#E4DFD5] object-cover bg-[#FAF8F4]"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[#1C1917]">
                    {referenceImage.fileName}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[#57534E]">
                    {referenceImage.width}×{referenceImage.height}px ·{" "}
                    {referenceImage.originalSizeKb}KB →{" "}
                    <span className="text-[#15803D] font-semibold">
                      {referenceImage.compressedSizeKb}KB
                    </span>
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-medium text-[#B45309] hover:underline"
                    >
                      Replace
                    </button>
                    <button
                      id="clear-reference-image"
                      type="button"
                      onClick={() => onReferenceImageChange(null)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {uploadError && (
            <p className="mt-1.5 text-xs font-medium text-red-700">
              {uploadError}
            </p>
          )}

          {/* Optional Scale Anchor Inputs */}
          <div className="mt-2.5 rounded-lg border border-[#E4DFD5] bg-white p-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#44403C]">
                <Ruler className="h-3 w-3 text-[#B45309]" />
                Scale Anchors (Optional, mm)
              </span>
              <span className="text-[10px] text-[#78716C]">
                Blank = ergonomic auto
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div className="min-w-0">
                <label
                  htmlFor="anchor-width-mm"
                  className="block text-[10px] text-[#78716C] mb-0.5"
                >
                  Width
                </label>
                <input
                  id="anchor-width-mm"
                  type="number"
                  min={30}
                  max={50000}
                  placeholder="1400"
                  value={scaleAnchor.widthMm ?? ""}
                  onChange={(e) => handleAnchorInput("widthMm", e.target.value)}
                  className="w-full min-w-0 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 font-mono text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#B45309] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="anchor-depth-mm"
                  className="block text-[10px] text-[#78716C] mb-0.5"
                >
                  Depth
                </label>
                <input
                  id="anchor-depth-mm"
                  type="number"
                  min={30}
                  max={50000}
                  placeholder="420"
                  value={scaleAnchor.depthMm ?? ""}
                  onChange={(e) => handleAnchorInput("depthMm", e.target.value)}
                  className="w-full min-w-0 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 font-mono text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#B45309] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="anchor-height-mm"
                  className="block text-[10px] text-[#78716C] mb-0.5"
                >
                  Height
                </label>
                <input
                  id="anchor-height-mm"
                  type="number"
                  min={30}
                  max={50000}
                  placeholder="750"
                  value={scaleAnchor.heightMm ?? ""}
                  onChange={(e) => handleAnchorInput("heightMm", e.target.value)}
                  className="w-full min-w-0 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-1.5 py-1 font-mono text-xs text-[#1C1917] placeholder:text-[#A8A29E] focus:border-[#B45309] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Prompt Bar + Mode Toggle */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              Parametric Prompt
            </h2>
            <div className="inline-flex rounded-lg border border-[#E4DFD5] bg-white p-0.5">
              <button
                id="mode-generate-btn"
                type="button"
                onClick={() => onModeChange("generate")}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  mode === "generate"
                    ? "bg-[#1C1917] text-white"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Generate New
              </button>
              <button
                id="mode-refine-btn"
                type="button"
                onClick={() => onModeChange("refine")}
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                  mode === "refine"
                    ? "bg-[#B45309] text-white"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Refine Current
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-[#E4DFD5] bg-white p-2.5 shadow-xs focus-within:border-[#B45309]">
            <textarea
              id="furniture-prompt-input"
              rows={3}
              value={prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  onSubmitPrompt();
                }
              }}
              placeholder={
                mode === "refine"
                  ? 'e.g., "Make it 30cm wider, add a middle divider, and switch to 12mm plywood"'
                  : 'e.g., "160cm wide walnut TV console with 3 open media bays and solid wood legs"'
              }
              className="w-full resize-none bg-transparent text-xs leading-relaxed text-[#1C1917] placeholder:text-[#A8A29E] focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#F0ECE3] pt-2">
              <span className="truncate text-[10px] text-[#78716C]">
                {geminiAvailable
                  ? "Gemini 4 Hydrogen + Validator"
                  : "Local Parametric Engine"}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {isGenerating && (
                  <button
                    id="cancel-prompt-btn"
                    type="button"
                    onClick={onCancelBuild}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Cancel
                  </button>
                )}
                <button
                  id="submit-prompt-btn"
                  type="button"
                  disabled={isGenerating || (!prompt.trim() && !referenceImage)}
                  onClick={onSubmitPrompt}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#92400E] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {getActiveStageLabel(buildLogs)}
                    </>
                  ) : mode === "refine" ? (
                    <>
                      <Wand2 className="h-3.5 w-3.5" />
                      Apply Refinement
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-3.5 w-3.5" />
                      Build Blueprint
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Friendly 503 Busy Banner */}
          {!isGenerating &&
            (lastBuildError?.code === "service_unavailable" ||
              lastBuildError?.status === 503) && (
              <div
                id="service-unavailable-banner"
                role="alert"
                className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50/95 p-3 shadow-2xs"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#92400E]">
                      AI Servers Temporarily Busy
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#78350F]">
                      {SERVICE_UNAVAILABLE_USER_MESSAGE}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <button
                        id="retry-generate-503-btn"
                        type="button"
                        onClick={onRetryGenerate ?? onSubmitPrompt}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#B45309] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#92400E]"
                      >
                        <RefreshCw className="h-3 w-3" />
                        Generate Again
                      </button>
                      <button
                        type="button"
                        onClick={onRetryLocalEngine}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#78350F] transition hover:bg-amber-100/60"
                      >
                        Run Offline
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* Quick Prompt Chips */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {chips.map((c, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onPromptChange(c)}
                className="inline-flex items-center gap-1 rounded-md border border-[#E4DFD5] bg-white px-2 py-1 text-left text-[10px] text-[#57534E] transition hover:border-[#B45309]/50 hover:text-[#1C1917]"
              >
                <ArrowRight className="h-2.5 w-2.5 shrink-0 text-[#B45309]" />
                <span className="line-clamp-1">{c}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Streaming Build Progress, Quota Status & Token Usage */}
        <section>
          <BuildProgressLog
            variant="compact"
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
            overlayMinimized={overlayMinimized}
            onExpandOverlay={onExpandOverlay}
            onCancel={onCancelBuild}
            onRetryLocalEngine={onRetryLocalEngine}
            onOpenSettings={onOpenSettings}
            onResetDailyUsage={onResetDailyUsage}
          />
        </section>

        {/* Inferred Scale Note Banner */}
        {blueprint.metadata.inferredScaleNote && (
          <section className="rounded-xl border border-amber-200 bg-amber-50/90 p-3">
            <div className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
              <div>
                <p className="text-[11px] font-semibold text-[#92400E]">
                  Inferred Scale Assumptions
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#78350F]">
                  {blueprint.metadata.inferredScaleNote}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Selected Part Inspector */}
        {selectedPart && (
          <section
            id="selected-part-inspector"
            className="rounded-xl border border-[#B45309]/40 bg-white p-3 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                  <Layers className="h-3 w-3" /> Selected Part
                </span>
                <h3 className="text-sm font-semibold text-[#1C1917]">
                  {selectedPart.label}
                </h3>
                <p className="font-mono text-[10px] text-[#78716C] flex items-center gap-1.5 flex-wrap">
                  <span>
                    {selectedPart.id} · role: {selectedPart.role}
                  </span>
                  {selectedPart.shape && selectedPart.shape !== "box" && (
                    <span className="rounded bg-[#FAF8F4] border border-[#E4DFD5] px-1 py-0.5 text-[9px] font-semibold uppercase text-[#57534E]">
                      {selectedPart.shape.replace("_", "-")}
                    </span>
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectPart(null)}
                className="rounded px-1.5 py-0.5 text-[11px] text-[#78716C] hover:bg-[#FAF8F4]"
              >
                Close
              </button>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-[#FAF8F4] p-2 font-mono text-[11px]">
              <div>
                <span className="block text-[9px] uppercase text-[#78716C]">
                  Dimensions (L×W×T)
                </span>
                <span className="font-medium text-[#1C1917]">
                  {formatDim(selectedPart.lengthMm, blueprint.metadata.units)} ×{" "}
                  {formatDim(selectedPart.widthMm, blueprint.metadata.units)} ×{" "}
                  {formatDim(selectedPart.thicknessMm, blueprint.metadata.units)}
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase text-[#78716C]">
                  Material &amp; Step
                </span>
                <span className="font-medium text-[#1C1917]">
                  {selectedPartMat?.name ?? selectedPart.materialId}
                  {selectedPartMat ? ` (${selectedPartMat.type.replace("_", " ")})` : ""} · Step{" "}
                  {selectedPart.assemblyStep}
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase text-[#78716C]">
                  Grain &amp; Edge Banding
                </span>
                <span className="text-[#44403C]">
                  {selectedPart.grainDirection} ·{" "}
                  {[
                    selectedPart.edgeBanding.top && "Top",
                    selectedPart.edgeBanding.bottom && "Btm",
                    selectedPart.edgeBanding.left && "L",
                    selectedPart.edgeBanding.right && "R",
                  ]
                    .filter(Boolean)
                    .join("/") || "None"}
                </span>
              </div>
              <div>
                <span className="block text-[9px] uppercase text-[#78716C]">
                  Center [X, Y, Z] mm
                </span>
                <span className="text-[#44403C]">
                  [{selectedPart.position.map((v) => Math.round(v)).join(", ")}]
                </span>
              </div>
            </div>

            {selectedPartConnections.length > 0 && (
              <div className="mt-2 space-y-1.5">
                <span className="text-[10px] font-semibold uppercase text-[#78716C]">
                  Connection &amp; Fastener Links
                </span>
                {selectedPartConnections.map((c) => {
                  const firstAnchor = c.anchorPoints[0];
                  return (
                    <div
                      key={c.id}
                      className="rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1.5 text-[11px] text-[#44403C]"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0">
                          <span className="font-semibold capitalize">
                            {c.jointType.replace(/_/g, " ")}
                          </span>{" "}
                          · {c.quantity}× {c.fastenerSpec}
                        </div>
                        {firstAnchor && onFocusPoint && (
                          <button
                            type="button"
                            onClick={() =>
                              onFocusPoint(
                                firstAnchor,
                                Math.max(
                                  320,
                                  (c.fastenerDetail?.diameterMm ?? 16) * 22
                                )
                              )
                            }
                            className="shrink-0 inline-flex items-center gap-0.5 rounded bg-[#1C1917] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white transition hover:bg-[#B45309]"
                            title="Zoom 3D camera onto connection point"
                          >
                            <Focus className="h-2.5 w-2.5" />
                            Zoom
                          </button>
                        )}
                      </div>
                      {c.fastenerDetail && (
                        <div className="mt-1 flex flex-wrap gap-1 font-mono text-[9px] text-[#57534E]">
                          <span className="rounded bg-white border border-[#E4DFD5] px-1 py-0.5">
                            Ø{c.fastenerDetail.diameterMm}×{c.fastenerDetail.lengthMm}mm
                          </span>
                          {c.fastenerDetail.grade && (
                            <span className="rounded bg-[#FEF3C7] border border-[#F59E0B]/40 px-1 py-0.5 text-[#92400E] font-semibold">
                              {c.fastenerDetail.grade}
                            </span>
                          )}
                          {c.fastenerDetail.includeNut && (
                            <span className="rounded bg-[#ECFDF5] border border-[#A7F3D0] px-1 py-0.5 text-[#065F46]">
                              +Nut
                            </span>
                          )}
                          {c.fastenerDetail.includeWasher && (
                            <span className="rounded bg-[#EFF6FF] border border-[#BFDBFE] px-1 py-0.5 text-[#1E40AF]">
                              +Washer
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Recent History */}
        {history.length > 0 && (
          <section>
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
              Iteration Log
            </h2>
            <div className="space-y-1.5">
              {history.slice(0, 4).map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-[#FAF8F4] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-[#57534E]">
                      {item.mode}
                    </span>
                    <span className="font-mono text-[10px] text-[#78716C]">
                      {item.engine === "gemini"
                        ? item.repaired
                          ? "Gemini (Auto-Repaired)"
                          : "Gemini Vision"
                        : item.engine === "local_parametric"
                        ? "Local Parametric"
                        : "Preset"}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-[#44403C]">
                    {item.prompt}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}
