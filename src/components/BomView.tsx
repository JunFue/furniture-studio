"use client";

import React from "react";
import { DollarSign, Layers, PackageCheck, Wrench } from "lucide-react";
import type { BillOfMaterials } from "@/lib/bom";
import { formatDim, type Unit } from "@/types/furniture";

interface BomViewProps {
  bom: BillOfMaterials;
  unit: Unit;
  priceOverrides: Record<string, number>;
  onPriceChange: (materialId: string, price: number) => void;
  selectedPartId: string | null;
  onSelectPart: (partId: string) => void;
}

export default function BomView({
  bom,
  unit,
  priceOverrides,
  onPriceChange,
  selectedPartId,
  onSelectPart,
}: BomViewProps) {
  return (
    <div className="h-full overflow-y-auto bg-[#F7F5F0] p-5 space-y-5">
      {/* Top Cost KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E4DFD5] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#78716C]">
            <Layers className="h-4 w-4 text-[#B45309]" />
            Stock Material Subtotal
          </div>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#1C1917]">
            ${bom.estimatedMaterialCost.toFixed(2)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E4DFD5] bg-white p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[#78716C]">
            <Wrench className="h-4 w-4 text-[#B45309]" />
            Hardware &amp; Edge Banding
          </div>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#1C1917]">
            ${bom.estimatedHardwareCost.toFixed(2)}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#78716C]">
            {bom.totalFasteners} fasteners · {bom.totalEdgeBandingMeters.toFixed(2)}m banding
          </p>
        </div>

        <div className="rounded-xl border border-[#B45309]/40 bg-[#FFFDF9] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#92400E]">
            <DollarSign className="h-4 w-4 text-[#B45309]" />
            Estimated Project Total
          </div>
          <p className="mt-1 font-mono text-2xl font-bold text-[#1C1917]">
            ${bom.estimatedTotalCost.toFixed(2)}
          </p>
          <p className="mt-0.5 text-[11px] text-[#78716C]">
            Edit unit prices below to match local supplier quotes
          </p>
        </div>
      </div>

      {/* Stock Shopping List */}
      <section className="rounded-xl border border-[#E4DFD5] bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] px-4 py-3">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-[#B45309]" />
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Stock Material Shopping List
            </h3>
          </div>
          <span className="text-xs text-[#78716C]">
            Calculated directly from 2D/1D Cut Optimizer
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              <tr>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Stock Size</th>
                <th className="px-4 py-2.5">Qty Needed</th>
                <th className="px-4 py-2.5">Yield</th>
                <th className="px-4 py-2.5">Unit Price ($)</th>
                <th className="px-4 py-2.5 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {bom.stockItems.map((item) => (
                <tr key={item.materialId} className="hover:bg-[#FCFBF8]">
                  <td className="px-4 py-2.5 font-medium text-[#1C1917]">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-3 w-3 rounded-sm border border-black/15"
                        style={{ backgroundColor: item.colorHex }}
                      />
                      <span>{item.materialName}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#57534E]">
                    {item.stockDimensions}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-[#1C1917]">
                    {item.unitsRequired}{" "}
                    {item.unitsRequired === 1 &&
                    (item.unitLabel === "sheets" || item.unitLabel === "lengths")
                      ? item.unitLabel.replace(/s$/, "")
                      : item.unitLabel}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#15803D]">
                    {item.utilizationPct.toFixed(1)}%
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="number"
                      min={0}
                      step={1}
                      aria-label={`Unit price for ${item.materialName}`}
                      value={priceOverrides[item.materialId] ?? item.unitPrice}
                      onChange={(e) =>
                        onPriceChange(
                          item.materialId,
                          Math.max(0, Number(e.target.value) || 0)
                        )
                      }
                      className="w-20 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 font-mono text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
                    />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-[#1C1917]">
                    ${item.subtotalCost.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edge Banding & Hardware Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs">
          <h3 className="text-sm font-semibold text-[#1C1917] mb-3">
            Edge Banding Requirements
          </h3>
          {bom.edgeBanding.length === 0 ? (
            <p className="text-xs text-[#78716C]">
              No edge-banded panels specified in this blueprint.
            </p>
          ) : (
            <div className="space-y-2">
              {bom.edgeBanding.map((eb) => (
                <div
                  key={eb.materialId}
                  className="flex items-center justify-between rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#1C1917]">
                      {eb.materialName}
                    </p>
                    <p className="text-[11px] text-[#78716C]">
                      {eb.bandedPartCount} parts · {eb.thicknessMm}mm wide banding
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="font-semibold text-[#1C1917]">
                      {eb.netMeters.toFixed(2)} m net
                    </p>
                    <p className="text-[11px] text-[#B45309]">
                      Buy {eb.recommendedMeters.toFixed(2)} m
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          id="bom-hardware-section"
          className="rounded-xl border border-[#E4DFD5] bg-white p-4 shadow-xs"
        >
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Connection Hardware &amp; Fasteners
            </h3>
            <span className="font-mono text-[11px] text-[#78716C]">
              {bom.totalFasteners} primary joints
            </span>
          </div>

          {(bom.fastenerBreakdown.bolts > 0 ||
            bom.fastenerBreakdown.nuts > 0 ||
            bom.fastenerBreakdown.washers > 0 ||
            bom.fastenerBreakdown.rivets > 0 ||
            bom.fastenerBreakdown.screws > 0) && (
            <div
              id="bom-fastener-breakdown"
              className="mb-3 flex flex-wrap gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] p-2 font-mono text-[11px]"
            >
              {bom.fastenerBreakdown.bolts > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 font-semibold text-[#1E3A8A]">
                  Bolts: {bom.fastenerBreakdown.bolts}
                </span>
              )}
              {bom.fastenerBreakdown.nuts > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 font-semibold text-[#065F46]">
                  Hex Nuts: {bom.fastenerBreakdown.nuts}
                </span>
              )}
              {bom.fastenerBreakdown.washers > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 font-semibold text-[#92400E]">
                  Washers: {bom.fastenerBreakdown.washers}
                </span>
              )}
              {bom.fastenerBreakdown.rivets > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 font-semibold text-[#B45309]">
                  Rivets: {bom.fastenerBreakdown.rivets}
                </span>
              )}
              {bom.fastenerBreakdown.screws > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 font-semibold text-[#3F6212]">
                  Screws: {bom.fastenerBreakdown.screws}
                </span>
              )}
              {bom.fastenerBreakdown.other > 0 && (
                <span className="rounded bg-white border border-[#E4DFD5] px-2 py-0.5 text-[#57534E]">
                  Other: {bom.fastenerBreakdown.other}
                </span>
              )}
            </div>
          )}

          {bom.hardware.length === 0 ? (
            <p className="text-xs text-[#78716C]">
              No fastener connections defined.
            </p>
          ) : (
            <div className="space-y-2">
              {bom.hardware.map((hw) => (
                <div
                  key={hw.key}
                  className="flex items-start justify-between gap-2 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[#1C1917]">
                      {hw.fastenerSpec}
                    </p>
                    <p className="text-[11px] capitalize text-[#78716C]">
                      {hw.jointType.replace(/_/g, " ")} · {hw.connectionCount} joint group(s)
                    </p>
                    {hw.kitBreakdown && (
                      <p className="mt-1 font-mono text-[10px] text-[#57534E]">
                        Kit: {hw.kitBreakdown}
                        {hw.fastenerDetail?.grade ? ` · ${hw.fastenerDetail.grade}` : ""}
                      </p>
                    )}
                  </div>
                  <span className="shrink-0 rounded-md bg-white border border-[#E4DFD5] px-2 py-0.5 font-mono font-semibold text-[#1C1917]">
                    {hw.totalQuantity}×
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Cut Parts Schedule */}
      <section className="rounded-xl border border-[#E4DFD5] bg-white shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] px-4 py-3">
          <h3 className="text-sm font-semibold text-[#1C1917]">
            Complete Cut Parts Schedule ({bom.partsSchedule.length} parts)
          </h3>
          <span className="text-xs text-[#78716C]">
            Click any row to highlight part in 3D
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAF8F4] text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
              <tr>
                <th className="px-4 py-2.5">Part</th>
                <th className="px-4 py-2.5">Material</th>
                <th className="px-4 py-2.5">Length</th>
                <th className="px-4 py-2.5">Width</th>
                <th className="px-4 py-2.5">Thick</th>
                <th className="px-4 py-2.5">Grain</th>
                <th className="px-4 py-2.5">Edge Band</th>
                <th className="px-4 py-2.5">Step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {bom.partsSchedule.map((row) => {
                const isSelected = selectedPartId === row.partId;
                return (
                  <tr
                    key={row.partId}
                    onClick={() => onSelectPart(row.partId)}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-[#FEF3C7]/70" : "hover:bg-[#FCFBF8]"
                    }`}
                  >
                    <td className="px-4 py-2 font-medium text-[#1C1917]">
                      {row.label}
                    </td>
                    <td className="px-4 py-2 text-[#57534E]">
                      {row.materialName}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#1C1917]">
                      {formatDim(row.lengthMm, unit)}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#1C1917]">
                      {formatDim(row.widthMm, unit)}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#57534E]">
                      {formatDim(row.thicknessMm, unit)}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#57534E]">
                      {row.grainDirection}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#B45309]">
                      {row.edgeBandingSummary}
                    </td>
                    <td className="px-4 py-2 font-mono text-[#57534E]">
                      #{row.assemblyStep}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
