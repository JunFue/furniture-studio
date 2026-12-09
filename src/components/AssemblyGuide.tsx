"use client";

import React from "react";
import { Eye, ListChecks, PlayCircle, Wrench } from "lucide-react";
import {
  formatDim,
  type FurnitureBlueprint,
} from "@/types/furniture";

interface AssemblyGuideProps {
  blueprint: FurnitureBlueprint;
  activeStep: number | null;
  onPreviewStepIn3D: (stepNumber: number | null) => void;
  onSelectPartIn3D: (partId: string) => void;
}

export default function AssemblyGuide({
  blueprint,
  activeStep,
  onPreviewStepIn3D,
  onSelectPartIn3D,
}: AssemblyGuideProps) {
  const partMap = new Map(blueprint.parts.map((p) => [p.id, p]));
  const sortedSteps = [...blueprint.assemblySteps].sort(
    (a, b) => a.stepNumber - b.stepNumber
  );

  return (
    <div className="h-full overflow-y-auto bg-[#F7F5F0] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#B45309]/10 text-[#B45309]">
            <ListChecks className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Step-by-Step Build &amp; Assembly Manual
            </h3>
            <p className="text-xs text-[#78716C]">
              Preview any structural stage and inspect joints directly inside the 3D Studio
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onPreviewStepIn3D(null)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
            activeStep === null
              ? "border-[#1C1917] bg-[#1C1917] text-white"
              : "border-[#E4DFD5] bg-[#FAF8F4] text-[#44403C] hover:bg-[#F0ECE3]"
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          Show Full Assembly
        </button>
      </div>

      <div className="space-y-3">
        {sortedSteps.map((step) => {
          const isCurrent = activeStep === step.stepNumber;
          const stepParts = step.partIds
            .map((id) => partMap.get(id))
            .filter((p): p is NonNullable<typeof p> => Boolean(p));

          const stepConnections = blueprint.connections.filter(
            (c) =>
              step.partIds.includes(c.partAId) || step.partIds.includes(c.partBId)
          );

          return (
            <article
              key={step.stepNumber}
              className={`rounded-xl border bg-white p-4 shadow-xs transition ${
                isCurrent ? "border-[#B45309]" : "border-[#E4DFD5]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold ${
                      isCurrent
                        ? "bg-[#B45309] text-white"
                        : "bg-[#FAF8F4] border border-[#E4DFD5] text-[#1C1917]"
                    }`}
                  >
                    {step.stepNumber}
                  </span>
                  <div>
                    <h4 className="text-sm font-semibold text-[#1C1917]">
                      {step.title}
                    </h4>
                    <p className="mt-1 text-xs leading-relaxed text-[#44403C]">
                      {step.instruction}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onPreviewStepIn3D(step.stepNumber)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#B45309]/40 bg-[#FEF3C7]/60 px-2.5 py-1.5 text-xs font-semibold text-[#92400E] transition hover:bg-[#FEF3C7]"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Preview Step {step.stepNumber} in 3D
                </button>
              </div>

              {stepParts.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5 pl-10">
                  {stepParts.map((part) => (
                    <button
                      key={part.id}
                      type="button"
                      onClick={() => onSelectPartIn3D(part.id)}
                      className="rounded-md border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-[11px] text-[#44403C] transition hover:border-[#B45309]/50 hover:text-[#1C1917]"
                    >
                      {part.label} ({formatDim(part.lengthMm, blueprint.metadata.units)}×
                      {formatDim(part.widthMm, blueprint.metadata.units)})
                    </button>
                  ))}
                </div>
              )}

              {stepConnections.length > 0 && (
                <div className="mt-2.5 pl-10 flex flex-wrap gap-2">
                  {stepConnections.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1 text-[11px] text-[#57534E]"
                    >
                      <Wrench className="h-3 w-3 text-[#B45309]" />
                      {c.quantity}× {c.fastenerSpec}
                      {c.fastenerDetail?.grade && (
                        <span className="rounded bg-[#FEF3C7] px-1 py-0.5 font-mono text-[9px] font-semibold text-[#92400E]">
                          {c.fastenerDetail.grade}
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
