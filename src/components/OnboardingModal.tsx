"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Compass,
  ImagePlus,
  Ruler,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { PRESET_LIST } from "@/lib/presets";
import {
  WORKSHOP_TOOLS,
  type StockStandard,
  type UserProfile,
  type WorkshopToolId,
} from "@/types/account";
import type { PresetKey, Unit } from "@/types/furniture";

export type OnboardingStartAction =
  | { kind: "preset"; presetKey: PresetKey }
  | { kind: "photo" }
  | { kind: "prompt"; samplePrompt?: string }
  | { kind: "keep" };

interface OnboardingModalProps {
  open: boolean;
  initialProfile: UserProfile;
  isFirstRun: boolean;
  onComplete: (profile: UserProfile, action: OnboardingStartAction) => void;
  onDismiss: () => void;
}

export default function OnboardingModal({
  open,
  initialProfile,
  isFirstRun,
  onComplete,
  onDismiss,
}: OnboardingModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [units, setUnits] = useState<Unit>(initialProfile.preferredUnits);
  const [stockStandard, setStockStandard] = useState<StockStandard>(
    initialProfile.stockStandard
  );
  const [kerfMm, setKerfMm] = useState<number>(initialProfile.defaultKerfMm);
  const [ownedTools, setOwnedTools] = useState<WorkshopToolId[]>(
    initialProfile.ownedTools
  );
  const [selectedPreset, setSelectedPreset] = useState<PresetKey>("bookshelf");

  if (!open) return null;

  const toggleTool = (id: WorkshopToolId) => {
    setOwnedTools((prev) => {
      if (prev.includes(id)) {
        // Keep at least one tool selected
        return prev.length > 1 ? prev.filter((t) => t !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const applyStockStandard = (std: StockStandard) => {
    setStockStandard(std);
    if (std === "imperial") {
      setUnits("in");
      setKerfMm(3.2);
    } else {
      setUnits("mm");
      setKerfMm(3.2);
    }
  };

  const buildUpdatedProfile = (): UserProfile => ({
    ...initialProfile,
    preferredUnits: units,
    stockStandard,
    defaultKerfMm: Math.max(0, Number(kerfMm) || 3.2),
    ownedTools,
    onboardingCompleted: true,
  });

  const finishWithAction = (action: OnboardingStartAction) => {
    onComplete(buildUpdatedProfile(), action);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1C1917] text-[#F59E0B]">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="onboarding-modal-title"
                className="text-sm font-bold text-[#1C1917]"
              >
                {isFirstRun
                  ? "Welcome to JoineryLab Studio"
                  : "Workshop Setup & Preferences"}
              </h2>
              <p className="text-xs text-[#78716C]">
                Step {step} of 3 · Tailor units, stock sheets &amp; AI joinery to
                your workshop
              </p>
            </div>
          </div>

          <button
            id="onboarding-skip-btn"
            type="button"
            onClick={onDismiss}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-[#78716C] hover:bg-[#F5F2EB] hover:text-[#1C1917]"
          >
            <span>Skip</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Step Progress Strip */}
        <div className="grid grid-cols-3 border-b border-[#E4DFD5] bg-[#FAF8F4]">
          {(
            [
              [1, "1. Units & Stock"],
              [2, "2. Workshop Tools"],
              [3, "3. Start Building"],
            ] as Array<[1 | 2 | 3, string]>
          ).map(([s, label]) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              className={`border-b-2 py-2.5 text-center font-mono text-[11px] font-semibold transition ${
                step === s
                  ? "border-[#B45309] bg-white text-[#1C1917]"
                  : step > s
                  ? "border-emerald-600/50 text-[#15803D]"
                  : "border-transparent text-[#78716C] hover:text-[#1C1917]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Step Body */}
        <div className="p-5">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                  <Ruler className="h-4 w-4 text-[#B45309]" />
                  Choose Measurement &amp; Sheet Stock Standard
                </h3>
                <p className="mt-1 text-xs text-[#57534E]">
                  Your cut-list optimizer, 3D dimension callouts, and Gemini
                  blueprints will automatically respect these defaults.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  id="onboarding-std-metric"
                  type="button"
                  onClick={() => applyStockStandard("metric")}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    stockStandard === "metric"
                      ? "border-[#B45309] bg-[#B45309]/8 shadow-2xs"
                      : "border-[#E4DFD5] bg-white hover:border-[#C9C1B4]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1C1917]">
                      Metric Standard (mm)
                    </span>
                    {stockStandard === "metric" && (
                      <Check className="h-4 w-4 text-[#B45309]" />
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#57534E]">
                    2440 × 1220 mm sheets · 18mm / 12mm / 6mm ply
                  </p>
                </button>

                <button
                  id="onboarding-std-imperial"
                  type="button"
                  onClick={() => applyStockStandard("imperial")}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    stockStandard === "imperial"
                      ? "border-[#B45309] bg-[#B45309]/8 shadow-2xs"
                      : "border-[#E4DFD5] bg-white hover:border-[#C9C1B4]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1C1917]">
                      Imperial Standard (in)
                    </span>
                    {stockStandard === "imperial" && (
                      <Check className="h-4 w-4 text-[#B45309]" />
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[#57534E]">
                    4 × 8 ft sheets · 3/4&quot; / 1/2&quot; / 1/4&quot; ply
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E4DFD5] bg-white p-3.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#44403C] mb-1">
                    Display Units
                  </label>
                  <div className="inline-flex rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-0.5">
                    {(["mm", "in"] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setUnits(u)}
                        className={`rounded-md px-3 py-1 font-mono text-xs font-semibold transition ${
                          units === u
                            ? "bg-white text-[#1C1917] shadow-2xs"
                            : "text-[#78716C]"
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="onboarding-kerf-mm"
                    className="block text-[11px] font-semibold text-[#44403C] mb-1"
                  >
                    Saw Blade Kerf (mm)
                  </label>
                  <input
                    id="onboarding-kerf-mm"
                    type="number"
                    min={0}
                    max={10}
                    step={0.1}
                    value={kerfMm}
                    onChange={(e) => setKerfMm(Number(e.target.value) || 0)}
                    className="w-28 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-1 font-mono text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
                  />
                  <span className="ml-2 font-mono text-[10px] text-[#78716C]">
                    3.2mm ≈ 1/8&quot;
                  </span>
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3.5">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                  <Wrench className="h-4 w-4 text-[#B45309]" />
                  Which Tools Do You Have in Your Shop?
                </h3>
                <p className="mt-1 text-xs text-[#57534E]">
                  Gemini 4 Hydrogen reads your tool profile so it only prescribes
                  joinery methods you can actually cut and assemble.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 max-h-72 overflow-y-auto pr-1">
                {WORKSHOP_TOOLS.map((tool) => {
                  const selected = ownedTools.includes(tool.id);
                  return (
                    <button
                      key={tool.id}
                      id={`onboarding-tool-${tool.id}`}
                      type="button"
                      onClick={() => toggleTool(tool.id)}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                        selected
                          ? "border-[#B45309] bg-[#FEF3C7]/45"
                          : "border-[#E4DFD5] bg-white hover:border-[#C9C1B4]"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          selected
                            ? "border-[#B45309] bg-[#B45309] text-white"
                            : "border-[#D6CFC2] bg-[#FAF8F4]"
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-[#1C1917]">
                            {tool.label}
                          </span>
                          <span className="rounded bg-[#FAF8F4] px-1 py-0.2 font-mono text-[9px] text-[#78716C]">
                            {tool.category}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[10px] leading-snug text-[#57534E]">
                          {tool.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]">
                  <Sparkles className="h-4 w-4 text-[#B45309]" />
                  Pick How You Want to Start
                </h3>
                <p className="mt-1 text-xs text-[#57534E]">
                  Start from a structurally-verified preset, upload a reference
                  photo, or jump straight into a custom prompt.
                </p>
              </div>

              <div className="rounded-xl border border-[#E4DFD5] bg-white p-3 space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                  Start from Verified Preset
                </span>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {PRESET_LIST.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setSelectedPreset(p.key)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition ${
                        selectedPreset === p.key
                          ? "border-[#B45309] bg-[#B45309]/10 text-[#1C1917]"
                          : "border-[#E4DFD5] bg-[#FAF8F4] text-[#44403C] hover:bg-white"
                      }`}
                    >
                      <div className="text-xs font-semibold">{p.shortLabel}</div>
                      <div className="truncate font-mono text-[10px] text-[#78716C]">
                        {p.tagline.split("·")[0].trim()}
                      </div>
                    </button>
                  ))}
                </div>
                <button
                  id="onboarding-start-preset-btn"
                  type="button"
                  onClick={() =>
                    finishWithAction({ kind: "preset", presetKey: selectedPreset })
                  }
                  className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#B45309] px-4 py-2 text-xs font-semibold text-white hover:bg-[#92400E]"
                >
                  Open Studio with{" "}
                  {PRESET_LIST.find((p) => p.key === selectedPreset)?.shortLabel}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => finishWithAction({ kind: "photo" })}
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2.5 text-xs font-semibold text-[#1C1917] hover:border-[#B45309]/60 hover:bg-[#FCFBF8]"
                >
                  <ImagePlus className="h-4 w-4 text-[#B45309]" />
                  Upload Reference Photo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    finishWithAction({
                      kind: "prompt",
                      samplePrompt:
                        "140cm wide modern white oak entry console table with lower slatted shelf and solid wood legs",
                    })
                  }
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3 py-2.5 text-xs font-semibold text-[#1C1917] hover:border-[#B45309]/60 hover:bg-[#FCFBF8]"
                >
                  <Sparkles className="h-4 w-4 text-[#B45309]" />
                  Try Custom AI Prompt
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation */}
        <div className="flex items-center justify-between border-t border-[#E4DFD5] bg-white px-5 py-3">
          <div>
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#F0ECE3]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back
              </button>
            ) : (
              <span className="font-mono text-[10px] text-[#78716C]">
                {ownedTools.length} tools selected · {units}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <button
                id="onboarding-next-btn"
                type="button"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#373330]"
              >
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                id="onboarding-save-only-btn"
                type="button"
                onClick={() => finishWithAction({ kind: "keep" })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3.5 py-1.5 text-xs font-semibold text-[#1C1917] hover:bg-[#F0ECE3]"
              >
                Save Preferences Only
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
