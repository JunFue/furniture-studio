"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Lock, Scissors, Unlock } from "lucide-react";
import type { CutListOptimizationResult, SheetLayout } from "@/lib/cutListOptimizer";
import { formatDim, type OptimizerSettings, type Unit } from "@/types/furniture";

interface CutListVisualizerProps {
  cutResult: CutListOptimizationResult;
  settings: OptimizerSettings;
  onSettingsChange: (next: OptimizerSettings) => void;
  unit: Unit;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
}

function SheetSvgDiagram({
  sheet,
  unit,
  selectedPartId,
  onSelectPart,
}: {
  sheet: SheetLayout;
  unit: Unit;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
}) {
  const L = sheet.stockLengthMm;
  const W = sheet.stockWidthMm;

  return (
    <div className="rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[#1C1917]">
            {sheet.materialName} — Sheet #{sheet.sheetIndex}
          </h4>
          <p className="font-mono text-[11px] text-[#78716C]">
            Stock: {formatDim(L, unit)} × {formatDim(W, unit)} × {sheet.thicknessMm}mm ·{" "}
            {sheet.placements.length} parts · Kerf {sheet.kerfMm}mm
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#15803D]">
            Yield {sheet.utilizationPct.toFixed(1)}%
          </span>
          <span className="rounded-full bg-[#FAF8F4] border border-[#E4DFD5] px-2.5 py-0.5 font-mono text-xs text-[#57534E]">
            Waste {sheet.wastePct.toFixed(1)}%
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${L} ${W}`}
          className="w-full max-w-[920px] rounded-lg border border-[#D6CFC2] bg-[#FAF8F4]"
          role="img"
          aria-label={`2D cut layout for ${sheet.materialName} sheet ${sheet.sheetIndex}`}
        >
          {/* Usable trim margin guide */}
          {sheet.trimMm > 0 && (
            <rect
              x={sheet.trimMm}
              y={sheet.trimMm}
              width={Math.max(10, L - 2 * sheet.trimMm)}
              height={Math.max(10, W - 2 * sheet.trimMm)}
              fill="none"
              stroke="#C9C1B4"
              strokeWidth={2.5}
              strokeDasharray="14 10"
            />
          )}

          {/* Shaded usable offcuts */}
          {sheet.offcuts.map((off, idx) => (
            <g key={`off-${idx}`}>
              <rect
                x={off.xMm}
                y={off.yMm}
                width={off.lengthMm}
                height={off.widthMm}
                fill="#EFECE4"
                stroke="#D6CFC2"
                strokeWidth={1.5}
              />
              {off.lengthMm >= 220 && off.widthMm >= 120 && (
                <text
                  x={off.xMm + off.lengthMm / 2}
                  y={off.yMm + off.widthMm / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#8A8277"
                  fontSize={24}
                  fontFamily="monospace"
                >
                  Offcut {Math.round(off.lengthMm)}×{Math.round(off.widthMm)}
                </text>
              )}
            </g>
          ))}

          {/* Guillotine saw cut lines */}
          {sheet.cutLines.map((line, idx) => (
            <line
              key={`cut-${idx}`}
              x1={line.x1}
              y1={line.y1}
              x2={line.x2}
              y2={line.y2}
              stroke="#B45309"
              strokeOpacity={0.35}
              strokeWidth={Math.max(2, sheet.kerfMm)}
              strokeDasharray="10 8"
            />
          ))}

          {/* Placed Furniture Parts */}
          {sheet.placements.map((p) => {
            const isSelected = selectedPartId === p.partId;
            const showLabel = p.placedLengthMm >= 140 && p.placedWidthMm >= 70;
            const fontSize = Math.min(34, Math.max(18, Math.min(p.placedLengthMm, p.placedWidthMm) * 0.14));

            return (
              <g
                key={p.partId}
                onClick={() => onSelectPart(p.partId)}
                className="cursor-pointer"
              >
                <rect
                  x={p.xMm}
                  y={p.yMm}
                  width={p.placedLengthMm}
                  height={p.placedWidthMm}
                  fill={isSelected ? "#FDE68A" : "#E7CEAB"}
                  stroke={isSelected ? "#B45309" : "#6F4E2E"}
                  strokeWidth={isSelected ? 5 : 2.5}
                  rx={3}
                />

                {/* Edge banding indicators on placed rectangle (respects 90° rotation) */}
                {(p.rotated ? p.edgeBanding.left : p.edgeBanding.top) && (
                  <line
                    x1={p.xMm + 4}
                    y1={p.yMm + 4}
                    x2={p.xMm + p.placedLengthMm - 4}
                    y2={p.yMm + 4}
                    stroke="#C2410C"
                    strokeWidth={5}
                  />
                )}
                {(p.rotated ? p.edgeBanding.right : p.edgeBanding.bottom) && (
                  <line
                    x1={p.xMm + 4}
                    y1={p.yMm + p.placedWidthMm - 4}
                    x2={p.xMm + p.placedLengthMm - 4}
                    y2={p.yMm + p.placedWidthMm - 4}
                    stroke="#C2410C"
                    strokeWidth={5}
                  />
                )}
                {(p.rotated ? p.edgeBanding.top : p.edgeBanding.left) && (
                  <line
                    x1={p.xMm + 4}
                    y1={p.yMm + 4}
                    x2={p.xMm + 4}
                    y2={p.yMm + p.placedWidthMm - 4}
                    stroke="#C2410C"
                    strokeWidth={5}
                  />
                )}
                {(p.rotated ? p.edgeBanding.bottom : p.edgeBanding.right) && (
                  <line
                    x1={p.xMm + p.placedLengthMm - 4}
                    y1={p.yMm + 4}
                    x2={p.xMm + p.placedLengthMm - 4}
                    y2={p.yMm + p.placedWidthMm - 4}
                    stroke="#C2410C"
                    strokeWidth={5}
                  />
                )}

                {showLabel && (
                  <>
                    <text
                      x={p.xMm + p.placedLengthMm / 2}
                      y={p.yMm + p.placedWidthMm / 2 - fontSize * 0.45}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#1C1917"
                      fontSize={fontSize}
                      fontWeight={700}
                    >
                      {p.label.length > 22 ? `${p.label.slice(0, 20)}…` : p.label}
                    </text>
                    <text
                      x={p.xMm + p.placedLengthMm / 2}
                      y={p.yMm + p.placedWidthMm / 2 + fontSize * 0.65}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#44403C"
                      fontSize={fontSize * 0.82}
                      fontFamily="monospace"
                    >
                      {Math.round(p.placedLengthMm)}×{Math.round(p.placedWidthMm)}mm
                      {p.rotated ? " ↻" : ""}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Placement Legend Chips */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {sheet.placements.map((p) => (
          <button
            key={p.partId}
            type="button"
            onClick={() => onSelectPart(p.partId)}
            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
              selectedPartId === p.partId
                ? "border-[#B45309] bg-[#FEF3C7] text-[#92400E] font-semibold"
                : "border-[#E4DFD5] bg-[#FAF8F4] text-[#44403C] hover:border-[#B45309]/50"
            }`}
          >
            {p.label} ({Math.round(p.placedLengthMm)}×{Math.round(p.placedWidthMm)})
          </button>
        ))}
      </div>
    </div>
  );
}

export default function CutListVisualizer({
  cutResult,
  settings,
  onSettingsChange,
  unit,
  selectedPartId,
  onSelectPart,
}: CutListVisualizerProps) {
  return (
    <div className="h-full overflow-y-auto bg-[#F7F5F0] p-5 space-y-5">
      {/* Optimizer Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#B45309]/10 text-[#B45309]">
            <Scissors className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[#1C1917]">
              2D Guillotine &amp; 1D Linear Cut Optimizer
            </h3>
            <p className="text-xs text-[#78716C]">
              Live kerf, edge-trim, and grain-direction bin packing across all stock materials
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="optimizer-kerf-input"
              className="text-xs font-medium text-[#57534E]"
            >
              Kerf (mm)
            </label>
            <input
              id="optimizer-kerf-input"
              type="number"
              min={0}
              max={12}
              step={0.1}
              value={settings.kerfMm}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  kerfMm: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-16 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="optimizer-trim-input"
              className="text-xs font-medium text-[#57534E]"
            >
              Trim (mm)
            </label>
            <input
              id="optimizer-trim-input"
              type="number"
              min={0}
              max={50}
              step={1}
              value={settings.trimMm}
              onChange={(e) =>
                onSettingsChange({
                  ...settings,
                  trimMm: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-16 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
          </div>

          <button
            id="optimizer-grain-toggle"
            type="button"
            onClick={() =>
              onSettingsChange({
                ...settings,
                respectGrain: !settings.respectGrain,
              })
            }
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              settings.respectGrain
                ? "border-[#B45309] bg-[#FEF3C7] text-[#92400E]"
                : "border-[#E4DFD5] bg-[#FAF8F4] text-[#57534E]"
            }`}
          >
            {settings.respectGrain ? (
              <Lock className="h-3.5 w-3.5" />
            ) : (
              <Unlock className="h-3.5 w-3.5" />
            )}
            {settings.respectGrain ? "Grain Locked" : "Free Rotation"}
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E4DFD5] bg-white p-3">
          <p className="text-[11px] font-medium text-[#78716C]">Sheet Goods</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-[#1C1917]">
            {cutResult.totalSheets} <span className="text-xs font-normal">sheets</span>
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-white p-3">
          <p className="text-[11px] font-medium text-[#78716C]">Sheet Efficiency</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-[#15803D]">
            {cutResult.overallSheetEfficiencyPct.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-white p-3">
          <p className="text-[11px] font-medium text-[#78716C]">Lumber / Tube Stock</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-[#1C1917]">
            {cutResult.totalLinearBars} <span className="text-xs font-normal">bars</span>
          </p>
        </div>
        <div className="rounded-xl border border-[#E4DFD5] bg-white p-3">
          <p className="text-[11px] font-medium text-[#78716C]">Linear Efficiency</p>
          <p className="mt-0.5 font-mono text-lg font-semibold text-[#15803D]">
            {cutResult.overallLinearEfficiencyPct.toFixed(1)}%
          </p>
        </div>
      </div>

      {/* Oversized Parts Alert */}
      {cutResult.oversizedParts.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" />
            <div>
              <h4 className="text-xs font-semibold text-red-900">
                Oversized Parts Exceed Stock Sheet Dimensions
              </h4>
              <ul className="mt-1 space-y-1 text-xs text-red-800">
                {cutResult.oversizedParts.map((o) => (
                  <li key={o.partId}>
                    <strong>{o.label}:</strong> {o.reason}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* 2D Sheet Cut Layouts */}
      {cutResult.sheetsByMaterial.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
              2D Sheet Goods Layouts (Orange ticks = Edge Banding · Dashed = Kerf Cuts)
            </h3>
            <span className="inline-flex items-center gap-1 text-xs text-[#15803D]">
              <CheckCircle2 className="h-3.5 w-3.5" /> Disjoint Guillotine Cuts
            </span>
          </div>
          {cutResult.sheetsByMaterial.flatMap((matOpt) =>
            matOpt.sheets.map((sheet) => (
              <SheetSvgDiagram
                key={`${sheet.materialId}-${sheet.sheetIndex}`}
                sheet={sheet}
                unit={unit}
                selectedPartId={selectedPartId}
                onSelectPart={onSelectPart}
              />
            ))
          )}
        </section>
      )}

      {/* 1D Linear Cutting Optimizer */}
      {cutResult.linearByMaterial.length > 0 && (
        <section className="space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
            1D Linear Stock Cutting Plan (Lumber &amp; Steel Tubing)
          </h3>

          {cutResult.linearByMaterial.map((linOpt) => (
            <div
              key={linOpt.material.id}
              className="rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-[#1C1917]">
                    {linOpt.material.name}
                  </h4>
                  <p className="font-mono text-[11px] text-[#78716C]">
                    Stock Bar Length: {formatDim(linOpt.material.stockLengthMm, unit)} ·{" "}
                    {linOpt.bars.length} bars required · {linOpt.totalParts} cuts
                  </p>
                </div>
                <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 font-mono text-xs font-semibold text-[#15803D]">
                  Yield {linOpt.utilizationPct.toFixed(1)}%
                </span>
              </div>

              <div className="space-y-2.5">
                {linOpt.bars.map((bar) => (
                  <div key={bar.barIndex} className="space-y-1">
                    <div className="flex items-center justify-between font-mono text-[11px] text-[#57534E]">
                      <span>Bar #{bar.barIndex}</span>
                      <span>
                        Used {Math.round(bar.usedMm)}mm · Offcut{" "}
                        {Math.round(bar.offcutMm)}mm ({bar.utilizationPct.toFixed(1)}%)
                      </span>
                    </div>
                    <svg
                      viewBox={`0 0 ${bar.stockLengthMm} 90`}
                      className="h-12 w-full rounded-lg border border-[#D6CFC2] bg-[#FAF8F4]"
                    >
                      {bar.cuts.map((cut) => {
                        const isSelected = selectedPartId === cut.partId;
                        return (
                          <g
                            key={cut.partId}
                            onClick={() => onSelectPart(cut.partId)}
                            className="cursor-pointer"
                          >
                            <rect
                              x={cut.startMm}
                              y={10}
                              width={cut.lengthMm}
                              height={70}
                              fill={
                                isSelected
                                  ? "#FDE68A"
                                  : linOpt.material.type === "metal_tube"
                                  ? "#3F3F46"
                                  : "#D9B98E"
                              }
                              stroke={isSelected ? "#B45309" : "#1C1917"}
                              strokeWidth={isSelected ? 6 : 2}
                              rx={4}
                            />
                            {cut.lengthMm >= 180 && (
                              <text
                                x={cut.startMm + cut.lengthMm / 2}
                                y={45}
                                textAnchor="middle"
                                dominantBaseline="central"
                                fill={
                                  linOpt.material.type === "metal_tube" && !isSelected
                                    ? "#FFFFFF"
                                    : "#1C1917"
                                }
                                fontSize={26}
                                fontFamily="monospace"
                                fontWeight={600}
                              >
                                {Math.round(cut.lengthMm)}mm
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
