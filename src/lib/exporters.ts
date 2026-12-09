import { jsPDF } from "jspdf";
import type { BillOfMaterials } from "@/lib/bom";
import type { CutListOptimizationResult } from "@/lib/cutListOptimizer";
import { formatDim, type FurnitureBlueprint, type ValidationResult } from "@/types/furniture";

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "furniture-blueprint"
  );
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvEscape(val: string | number): string {
  const str = String(val);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportBlueprintJSON(blueprint: FurnitureBlueprint): void {
  const json = JSON.stringify(blueprint, null, 2);
  triggerDownload(
    new Blob([json], { type: "application/json;charset=utf-8" }),
    `${slugify(blueprint.metadata.name)}.blueprint.json`
  );
}

export function exportCutListCSV(
  blueprint: FurnitureBlueprint,
  cutResult: CutListOptimizationResult,
  bom: BillOfMaterials
): void {
  const lines: string[] = [];

  lines.push(`Project,${csvEscape(blueprint.metadata.name)}`);
  lines.push(
    `Overall Dimensions (mm),${blueprint.metadata.overallWidthMm} x ${blueprint.metadata.overallDepthMm} x ${blueprint.metadata.overallHeightMm}`
  );
  lines.push(
    `Kerf (mm),${cutResult.settings.kerfMm},Trim (mm),${cutResult.settings.trimMm},Respect Grain,${cutResult.settings.respectGrain}`
  );
  lines.push("");

  lines.push("CUT PARTS SCHEDULE");
  lines.push(
    [
      "Part ID",
      "Label",
      "Role",
      "Material",
      "Length (mm)",
      "Width (mm)",
      "Thickness (mm)",
      "Grain",
      "Edge Banding",
      "Edge Banding (mm)",
      "Assembly Step",
    ].join(",")
  );

  for (const row of bom.partsSchedule) {
    lines.push(
      [
        csvEscape(row.partId),
        csvEscape(row.label),
        csvEscape(row.role),
        csvEscape(row.materialName),
        row.lengthMm,
        row.widthMm,
        row.thicknessMm,
        row.grainDirection,
        csvEscape(row.edgeBandingSummary),
        row.edgeBandingMm,
        row.assemblyStep,
      ].join(",")
    );
  }

  lines.push("");
  lines.push("STOCK BILL OF MATERIALS");
  lines.push(
    [
      "Material",
      "Type",
      "Stock Size",
      "Units Required",
      "Unit Type",
      "Efficiency (%)",
      "Unit Price ($)",
      "Subtotal ($)",
    ].join(",")
  );
  for (const item of bom.stockItems) {
    lines.push(
      [
        csvEscape(item.materialName),
        item.type,
        csvEscape(item.stockDimensions),
        item.unitsRequired,
        item.unitLabel,
        item.utilizationPct.toFixed(1),
        item.unitPrice.toFixed(2),
        item.subtotalCost.toFixed(2),
      ].join(",")
    );
  }

  lines.push("");
  lines.push("HARDWARE & FASTENERS");
  lines.push(["Joint Type", "Fastener Spec", "Quantity", "Notes"].join(","));
  for (const hw of bom.hardware) {
    lines.push(
      [
        csvEscape(hw.jointType),
        csvEscape(hw.fastenerSpec),
        hw.totalQuantity,
        csvEscape(hw.notes.join("; ")),
      ].join(",")
    );
  }

  const csvContent = lines.join("\n");
  triggerDownload(
    new Blob([csvContent], { type: "text/csv;charset=utf-8" }),
    `${slugify(blueprint.metadata.name)}-cutlist.csv`
  );
}

export function exportBuildSheetPDF(
  blueprint: FurnitureBlueprint,
  cutResult: CutListOptimizationResult,
  bom: BillOfMaterials,
  validation: ValidationResult,
  snapshotDataUrl?: string
): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  const unit = blueprint.metadata.units;

  let y = 16;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 16) {
      doc.addPage();
      y = 16;
    }
  };

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(28, 25, 23);
  doc.text(blueprint.metadata.name, margin, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 95, 88);
  const descLines = doc.splitTextToSize(blueprint.metadata.description, contentW);
  doc.text(descLines, margin, y);
  y += descLines.length * 4 + 3;

  // Spec bar
  doc.setFillColor(247, 245, 240);
  doc.setDrawColor(224, 219, 210);
  doc.rect(margin, y, contentW, 14, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(28, 25, 23);
  doc.text(
    `Dimensions: ${formatDim(blueprint.metadata.overallWidthMm, unit)} W × ${formatDim(
      blueprint.metadata.overallDepthMm,
      unit
    )} D × ${formatDim(blueprint.metadata.overallHeightMm, unit)} H`,
    margin + 4,
    y + 5.5
  );
  const bulkSummary =
    cutResult.bulkByMaterial.length > 0
      ? `   |   Bulk: ${cutResult.bulkByMaterial
          .map((b) => `${b.unitsRequired} ${b.billingUnit}`)
          .join(", ")}`
      : "";
  doc.text(
    `Parts: ${blueprint.parts.length}   |   Sheets: ${cutResult.totalSheets}   |   Bars/Beams: ${cutResult.totalLinearBars}${bulkSummary}   |   Est. Cost: $${bom.estimatedTotalCost.toFixed(0)}`,
    margin + 4,
    y + 10.5
  );
  y += 18;

  if (blueprint.metadata.inferredScaleNote) {
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.setTextColor(140, 82, 16);
    const noteLines = doc.splitTextToSize(
      `Scale Note: ${blueprint.metadata.inferredScaleNote}`,
      contentW
    );
    doc.text(noteLines, margin, y);
    y += noteLines.length * 4 + 3;
  }

  // Validation status
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(validation.valid ? 21 : 185, validation.valid ? 128 : 28, validation.valid ? 61 : 28);
  doc.text(
    validation.valid
      ? `Structural Validation: PASS (${validation.summary.warnings} warnings, ${validation.summary.groundedPartCount}/${validation.summary.totalPartCount} grounded parts)`
      : `Structural Validation: ${validation.summary.errors} Error(s), ${validation.summary.warnings} Warning(s)`,
    margin,
    y
  );
  y += 6;

  // 3D Snapshot
  if (snapshotDataUrl) {
    ensureSpace(72);
    try {
      doc.setDrawColor(224, 219, 210);
      doc.rect(margin, y, contentW, 66);
      doc.addImage(snapshotDataUrl, "PNG", margin + 1, y + 1, contentW - 2, 64, undefined, "FAST");
      y += 72;
    } catch {
      // Ignore snapshot rendering failure
    }
  }

  // Section: Stock Bill of Materials
  ensureSpace(26);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(28, 25, 23);
  doc.text("1. Stock Bill of Materials & Edge Banding", margin, y);
  y += 5;

  doc.setFontSize(8);
  doc.setFillColor(238, 234, 226);
  doc.rect(margin, y, contentW, 6, "F");
  doc.text("Material", margin + 2, y + 4);
  doc.text("Stock Size", margin + 72, y + 4);
  doc.text("Qty", margin + 124, y + 4);
  doc.text("Yield", margin + 142, y + 4);
  doc.text("Cost", margin + 164, y + 4);
  y += 6.5;

  doc.setFont("helvetica", "normal");
  for (const item of bom.stockItems) {
    ensureSpace(6);
    doc.text(item.materialName.slice(0, 36), margin + 2, y + 3.8);
    doc.text(item.stockDimensions.slice(0, 26), margin + 72, y + 3.8);
    const unitText =
      item.unitLabel === "sheets" || item.unitLabel === "lengths"
        ? item.unitsRequired === 1
          ? item.unitLabel.replace(/s$/, "")
          : item.unitLabel
        : item.unitLabel;
    doc.text(`${item.unitsRequired} ${unitText}`, margin + 124, y + 3.8);
    doc.text(`${item.utilizationPct.toFixed(0)}%`, margin + 142, y + 3.8);
    doc.text(`$${item.subtotalCost.toFixed(2)}`, margin + 164, y + 3.8);
    y += 5.5;
  }

  if (bom.totalEdgeBandingMeters > 0) {
    ensureSpace(6);
    doc.setFont("helvetica", "italic");
    doc.text(
      `Edge Banding Required: ${bom.totalEdgeBandingMeters.toFixed(2)} m net (order ${(
        bom.totalEdgeBandingMeters * 1.12
      ).toFixed(2)} m with 12% allowance)`,
      margin + 2,
      y + 4
    );
    y += 7;
  }

  // Section: Parts Cut Schedule
  y += 4;
  ensureSpace(22);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("2. Cut & Component Parts Schedule", margin, y);
  y += 5;

  doc.setFontSize(7.8);
  doc.setFillColor(238, 234, 226);
  doc.rect(margin, y, contentW, 6, "F");
  doc.text("Part", margin + 2, y + 4);
  doc.text("Material", margin + 52, y + 4);
  doc.text("L × W × T (mm)", margin + 105, y + 4);
  doc.text("Grain", margin + 140, y + 4);
  doc.text("Edge", margin + 158, y + 4);
  doc.text("Step", margin + 172, y + 4);
  y += 6.5;

  doc.setFont("helvetica", "normal");
  for (const row of bom.partsSchedule) {
    ensureSpace(5.5);
    doc.text(row.label.slice(0, 26), margin + 2, y + 3.5);
    doc.text(row.materialName.slice(0, 26), margin + 52, y + 3.5);
    doc.text(
      `${row.lengthMm} × ${row.widthMm} × ${row.thicknessMm}`,
      margin + 105,
      y + 3.5
    );
    doc.text(row.grainDirection, margin + 140, y + 3.5);
    doc.text(row.edgeBandingSummary, margin + 158, y + 3.5);
    doc.text(`${row.assemblyStep}`, margin + 172, y + 3.5);
    y += 5;
  }

  // Section: 2D Sheet Cut Diagrams
  if (cutResult.totalSheets > 0) {
    doc.addPage();
    y = 16;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("3. Optimized 2D Sheet & Pattern Cut Diagrams", margin, y);
    y += 7;

    for (const matOpt of cutResult.sheetsByMaterial) {
      for (const sheet of matOpt.sheets) {
        const drawW = contentW;
        const drawH = (sheet.stockWidthMm / sheet.stockLengthMm) * drawW;
        ensureSpace(drawH + 14);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.setTextColor(28, 25, 23);
        doc.text(
          `${sheet.materialName} — Sheet #${sheet.sheetIndex} (${sheet.stockLengthMm}×${sheet.stockWidthMm}mm, Yield ${sheet.utilizationPct.toFixed(
            1
          )}%, Kerf ${sheet.kerfMm}mm)`,
          margin,
          y
        );
        y += 3;

        doc.setFillColor(250, 248, 244);
        doc.setDrawColor(120, 113, 108);
        doc.rect(margin, y, drawW, drawH, "FD");

        const scaleX = drawW / sheet.stockLengthMm;
        const scaleY = drawH / sheet.stockWidthMm;

        for (const p of sheet.placements) {
          const px = margin + p.xMm * scaleX;
          const py = y + p.yMm * scaleY;
          const pw = p.placedLengthMm * scaleX;
          const ph = p.placedWidthMm * scaleY;

          if (p.shape === "gable") {
            doc.setFillColor(246, 238, 224);
            doc.setDrawColor(180, 150, 110);
            doc.rect(px, py, pw, ph, "FD");
            doc.setFillColor(229, 207, 174);
            doc.setDrawColor(140, 92, 42);
            doc.triangle(px, py + ph, px + pw, py + ph, px + pw / 2, py, "FD");
          } else if (p.shape === "wedge") {
            doc.setFillColor(246, 238, 224);
            doc.setDrawColor(180, 150, 110);
            doc.rect(px, py, pw, ph, "FD");
            doc.setFillColor(229, 207, 174);
            doc.setDrawColor(140, 92, 42);
            doc.triangle(px, py + ph, px + pw, py + ph, px, py, "FD");
          } else {
            doc.setFillColor(229, 207, 174);
            doc.setDrawColor(140, 92, 42);
            doc.rect(px, py, pw, ph, "FD");
          }

          if (pw > 14 && ph > 6) {
            doc.setFont("helvetica", "bold");
            doc.setFontSize(6.5);
            doc.setTextColor(28, 25, 23);
            doc.text(p.label.slice(0, 16), px + 1.5, py + 4);
            doc.setFont("helvetica", "normal");
            doc.text(
              `${Math.round(p.placedLengthMm)}×${Math.round(p.placedWidthMm)}`,
              px + 1.5,
              py + 7.2
            );
          }
        }
        y += drawH + 9;
      }
    }
  }

  // Section: Hardware & Assembly Steps
  ensureSpace(35);
  y += 2;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(28, 25, 23);
  doc.text("4. Hardware, Fasteners & Assembly Sequence", margin, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  for (const hw of bom.hardware) {
    ensureSpace(6);
    doc.text(
      `• ${hw.totalQuantity}× ${hw.fastenerSpec} (${hw.jointType.replace(/_/g, " ")})`,
      margin + 2,
      y
    );
    y += 5;
  }

  y += 3;
  for (const step of [...blueprint.assemblySteps].sort(
    (a, b) => a.stepNumber - b.stepNumber
  )) {
    ensureSpace(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.text(`Step ${step.stepNumber}: ${step.title}`, margin, y);
    y += 4.5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    const lines = doc.splitTextToSize(step.instruction, contentW - 4);
    doc.text(lines, margin + 3, y);
    y += lines.length * 4 + 3;
  }

  doc.save(`${slugify(blueprint.metadata.name)}-build-sheet.pdf`);
}
