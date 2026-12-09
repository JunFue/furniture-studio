import type {
  EdgeBanding,
  FurnitureBlueprint,
  GrainDirection,
  Material,
  OptimizerSettings,
  Part,
  PartShape,
} from "@/types/furniture";

export interface PlacedSheetPart {
  partId: string;
  label: string;
  role: string;
  shape?: PartShape;
  xMm: number;
  yMm: number;
  placedLengthMm: number; // horizontal extent on sheet (along stockLengthMm)
  placedWidthMm: number; // vertical extent on sheet (along stockWidthMm)
  origLengthMm: number;
  origWidthMm: number;
  thicknessMm: number;
  rotated: boolean;
  grainDirection: GrainDirection;
  edgeBanding: EdgeBanding;
}

export interface SheetRect {
  xMm: number;
  yMm: number;
  lengthMm: number;
  widthMm: number;
}

export interface CutLineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SheetLayout {
  sheetIndex: number;
  materialId: string;
  materialName: string;
  stockLengthMm: number;
  stockWidthMm: number;
  thicknessMm: number;
  trimMm: number;
  kerfMm: number;
  placements: PlacedSheetPart[];
  offcuts: SheetRect[];
  cutLines: CutLineSegment[];
  usedAreaMm2: number;
  totalAreaMm2: number;
  utilizationPct: number;
  wastePct: number;
}

export interface MaterialSheetOptimization {
  material: Material;
  sheets: SheetLayout[];
  totalParts: number;
  totalUsedAreaMm2: number;
  totalStockAreaMm2: number;
  utilizationPct: number;
  wastePct: number;
  oversizedPartIds: string[];
}

export interface LinearCutSegment {
  partId: string;
  label: string;
  role: string;
  startMm: number;
  lengthMm: number;
}

export interface LinearBarLayout {
  barIndex: number;
  materialId: string;
  materialName: string;
  stockLengthMm: number;
  trimMm: number;
  kerfMm: number;
  cuts: LinearCutSegment[];
  offcutMm: number;
  usedMm: number;
  utilizationPct: number;
}

export interface MaterialLinearOptimization {
  material: Material;
  bars: LinearBarLayout[];
  totalParts: number;
  totalUsedMm: number;
  totalStockMm: number;
  utilizationPct: number;
  wastePct: number;
  oversizedPartIds: string[];
}

export interface BulkPartEstimate {
  partId: string;
  label: string;
  role: string;
  shape: PartShape;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  areaM2: number;
  volumeM3: number;
}

export interface MaterialBulkEstimate {
  material: Material;
  parts: BulkPartEstimate[];
  totalParts: number;
  totalAreaM2: number;
  totalVolumeM3: number;
  billingUnit: "m³" | "m²";
  unitsRequired: number;
}

export interface CutListOptimizationResult {
  settings: OptimizerSettings;
  sheetsByMaterial: MaterialSheetOptimization[];
  linearByMaterial: MaterialLinearOptimization[];
  bulkByMaterial: MaterialBulkEstimate[];
  totalSheets: number;
  totalLinearBars: number;
  overallSheetEfficiencyPct: number;
  overallLinearEfficiencyPct: number;
  oversizedParts: Array<{ partId: string; label: string; reason: string }>;
}

interface FreeRect {
  x: number;
  y: number;
  w: number; // along stockLengthMm
  h: number; // along stockWidthMm
}

interface OrientationOption {
  w: number;
  h: number;
  rotated: boolean;
}

function getAllowedOrientations(
  part: Part,
  material: Material,
  respectGrain: boolean
): OrientationOption[] {
  const lockGrain = respectGrain && material.woodGrain && part.grainDirection !== "none";
  if (lockGrain) {
    if (part.grainDirection === "length") {
      // Grain runs along stockLength (horizontal X)
      return [{ w: part.lengthMm, h: part.widthMm, rotated: false }];
    }
    // grainDirection === "width": rotate 90deg so widthMm runs along stockLength
    return [{ w: part.widthMm, h: part.lengthMm, rotated: true }];
  }
  if (Math.abs(part.lengthMm - part.widthMm) < 0.01) {
    return [{ w: part.lengthMm, h: part.widthMm, rotated: false }];
  }
  return [
    { w: part.lengthMm, h: part.widthMm, rotated: false },
    { w: part.widthMm, h: part.lengthMm, rotated: true },
  ];
}

function splitFreeRect(
  rect: FreeRect,
  pw: number,
  ph: number,
  kerf: number
): { nextRects: FreeRect[]; cuts: CutLineSegment[] } {
  const remW = rect.w - pw - kerf;
  const remH = rect.h - ph - kerf;

  // Evaluate Horizontal vs Vertical guillotine split: pick whichever creates the larger max leftover area
  const horizRightArea = remW > 0 ? remW * ph : 0;
  const horizBottomArea = remH > 0 ? rect.w * remH : 0;
  const horizBest = Math.max(horizRightArea, horizBottomArea);

  const vertRightArea = remW > 0 ? remW * rect.h : 0;
  const vertBottomArea = remH > 0 ? pw * remH : 0;
  const vertBest = Math.max(vertRightArea, vertBottomArea);

  const nextRects: FreeRect[] = [];

  if (horizBest >= vertBest) {
    // Horizontal guillotine split first along y = rect.y + ph
    if (remW > 1 && ph > 1) {
      nextRects.push({ x: rect.x + pw + kerf, y: rect.y, w: remW, h: ph });
    }
    if (rect.w > 1 && remH > 1) {
      nextRects.push({ x: rect.x, y: rect.y + ph + kerf, w: rect.w, h: remH });
    }
    return {
      nextRects,
      cuts: [
        ...(remH > 0.1
          ? [
              {
                x1: rect.x,
                y1: rect.y + ph + kerf / 2,
                x2: rect.x + rect.w,
                y2: rect.y + ph + kerf / 2,
              },
            ]
          : []),
        ...(remW > 0.1
          ? [
              {
                x1: rect.x + pw + kerf / 2,
                y1: rect.y,
                x2: rect.x + pw + kerf / 2,
                y2: rect.y + ph,
              },
            ]
          : []),
      ],
    };
  } else {
    // Vertical guillotine split first along x = rect.x + pw
    if (remW > 1 && rect.h > 1) {
      nextRects.push({ x: rect.x + pw + kerf, y: rect.y, w: remW, h: rect.h });
    }
    if (pw > 1 && remH > 1) {
      nextRects.push({ x: rect.x, y: rect.y + ph + kerf, w: pw, h: remH });
    }
    return {
      nextRects,
      cuts: [
        ...(remW > 0.1
          ? [
              {
                x1: rect.x + pw + kerf / 2,
                y1: rect.y,
                x2: rect.x + pw + kerf / 2,
                y2: rect.y + rect.h,
              },
            ]
          : []),
        ...(remH > 0.1
          ? [
              {
                x1: rect.x,
                y1: rect.y + ph + kerf / 2,
                x2: rect.x + pw,
                y2: rect.y + ph + kerf / 2,
              },
            ]
          : []),
      ],
    };
  }
}

interface InternalSheetBin {
  freeRects: FreeRect[];
  placements: PlacedSheetPart[];
  cutLines: CutLineSegment[];
}

function getEffectiveSheetSettings(
  material: Material,
  settings: OptimizerSettings
): { trim: number; kerf: number } {
  const baseTrim = Math.max(0, settings.trimMm);
  const baseKerf = Math.max(0, settings.kerfMm);

  if (material.type === "paper_sheet") {
    return {
      trim: material.stockLengthMm <= 600 ? Math.min(baseTrim, 3) : baseTrim,
      kerf: Math.min(baseKerf, 0.5),
    };
  }
  return { trim: baseTrim, kerf: baseKerf };
}

function runGuillotinePack(
  parts: Part[],
  material: Material,
  settings: OptimizerSettings,
  sortMode: "area" | "maxSide" | "height"
): { sheets: SheetLayout[]; oversizedPartIds: string[] } {
  const { trim, kerf } = getEffectiveSheetSettings(material, settings);
  const stockL = material.stockLengthMm;
  const stockW = material.stockWidthMm;
  const usableL = Math.max(10, stockL - 2 * trim);
  const usableW = Math.max(10, stockW - 2 * trim);

  const sorted = [...parts].sort((a, b) => {
    if (sortMode === "area") {
      return b.lengthMm * b.widthMm - a.lengthMm * a.widthMm;
    }
    if (sortMode === "maxSide") {
      return Math.max(b.lengthMm, b.widthMm) - Math.max(a.lengthMm, a.widthMm);
    }
    return b.widthMm - a.widthMm || b.lengthMm - a.lengthMm;
  });

  const bins: InternalSheetBin[] = [];
  const oversizedPartIds: string[] = [];

  const createBin = (): InternalSheetBin => ({
    freeRects: [{ x: trim, y: trim, w: usableL, h: usableW }],
    placements: [],
    cutLines: [],
  });

  for (const part of sorted) {
    const orientations = getAllowedOrientations(part, material, settings.respectGrain);
    const fittable = orientations.filter((o) => o.w <= usableL && o.h <= usableW);

    if (fittable.length === 0) {
      oversizedPartIds.push(part.id);
      continue;
    }

    let bestBinIdx = -1;
    let bestRectIdx = -1;
    let bestOrient: OrientationOption | null = null;
    let bestShortSide = Infinity;
    let bestLongSide = Infinity;

    for (let bIdx = 0; bIdx < bins.length; bIdx++) {
      const bin = bins[bIdx];
      for (let rIdx = 0; rIdx < bin.freeRects.length; rIdx++) {
        const rect = bin.freeRects[rIdx];
        for (const orient of fittable) {
          if (orient.w <= rect.w + 0.01 && orient.h <= rect.h + 0.01) {
            const leftOverW = Math.max(0, rect.w - orient.w);
            const leftOverH = Math.max(0, rect.h - orient.h);
            const shortSide = Math.min(leftOverW, leftOverH);
            const longSide = Math.max(leftOverW, leftOverH);
            if (
              shortSide < bestShortSide ||
              (Math.abs(shortSide - bestShortSide) < 0.01 && longSide < bestLongSide)
            ) {
              bestBinIdx = bIdx;
              bestRectIdx = rIdx;
              bestOrient = orient;
              bestShortSide = shortSide;
              bestLongSide = longSide;
            }
          }
        }
      }
      // First-bin preference if fit is very tight, otherwise check all open sheets
      if (bestBinIdx !== -1 && bestShortSide < 15) break;
    }

    if (bestBinIdx === -1 || !bestOrient) {
      const newBin = createBin();
      bins.push(newBin);
      bestBinIdx = bins.length - 1;
      bestRectIdx = 0;
      // Pick orientation leaving largest free rect on fresh sheet
      bestOrient = fittable.reduce((prev, cur) => {
        const prevRem = Math.max(usableL - prev.w, usableW - prev.h);
        const curRem = Math.max(usableL - cur.w, usableW - cur.h);
        return curRem > prevRem ? cur : prev;
      });
    }

    const targetBin = bins[bestBinIdx];
    const targetRect = targetBin.freeRects[bestRectIdx];

    targetBin.placements.push({
      partId: part.id,
      label: part.label,
      role: part.role,
      shape: part.shape ?? "box",
      xMm: targetRect.x,
      yMm: targetRect.y,
      placedLengthMm: bestOrient.w,
      placedWidthMm: bestOrient.h,
      origLengthMm: part.lengthMm,
      origWidthMm: part.widthMm,
      thicknessMm: part.thicknessMm,
      rotated: bestOrient.rotated,
      grainDirection: part.grainDirection,
      edgeBanding: part.edgeBanding,
    });

    targetBin.freeRects.splice(bestRectIdx, 1);
    const { nextRects, cuts } = splitFreeRect(targetRect, bestOrient.w, bestOrient.h, kerf);
    targetBin.freeRects.push(...nextRects);
    targetBin.cutLines.push(...cuts);
  }

  const totalAreaMm2 = stockL * stockW;
  const minOffcutDim = material.type === "paper_sheet" ? 10 : 25;
  const sheets: SheetLayout[] = bins.map((bin, idx) => {
    const usedAreaMm2 = bin.placements.reduce(
      (acc, p) => acc + p.placedLengthMm * p.placedWidthMm,
      0
    );
    const utilizationPct = Math.min(100, (usedAreaMm2 / totalAreaMm2) * 100);
    return {
      sheetIndex: idx + 1,
      materialId: material.id,
      materialName: material.name,
      stockLengthMm: stockL,
      stockWidthMm: stockW,
      thicknessMm: material.thicknessMm,
      trimMm: trim,
      kerfMm: kerf,
      placements: bin.placements,
      offcuts: bin.freeRects
        .filter((r) => r.w >= minOffcutDim && r.h >= minOffcutDim)
        .map((r) => ({ xMm: r.x, yMm: r.y, lengthMm: r.w, widthMm: r.h })),
      cutLines: bin.cutLines,
      usedAreaMm2,
      totalAreaMm2,
      utilizationPct,
      wastePct: Math.max(0, 100 - utilizationPct),
    };
  });

  return { sheets, oversizedPartIds };
}

export function optimizeSheetCuts(
  blueprint: FurnitureBlueprint,
  settings: OptimizerSettings
): {
  byMaterial: MaterialSheetOptimization[];
  oversizedParts: Array<{ partId: string; label: string; reason: string }>;
} {
  const sheetMaterials = blueprint.materials.filter(
    (m) => m.type === "sheet" || m.type === "paper_sheet" || m.type === "glass"
  );
  const byMaterial: MaterialSheetOptimization[] = [];
  const oversizedParts: Array<{ partId: string; label: string; reason: string }> = [];

  for (const mat of sheetMaterials) {
    const matParts = blueprint.parts.filter((p) => p.materialId === mat.id);
    if (matParts.length === 0) continue;

    const { trim } = getEffectiveSheetSettings(mat, settings);
    const candidates = (["area", "maxSide", "height"] as const).map((mode) =>
      runGuillotinePack(matParts, mat, settings, mode)
    );

    candidates.sort((a, b) => {
      if (a.sheets.length !== b.sheets.length) {
        return a.sheets.length - b.sheets.length;
      }
      const utilA =
        a.sheets.reduce((s, sh) => s + sh.usedAreaMm2, 0) /
        Math.max(1, a.sheets.length * mat.stockLengthMm * mat.stockWidthMm);
      const utilB =
        b.sheets.reduce((s, sh) => s + sh.usedAreaMm2, 0) /
        Math.max(1, b.sheets.length * mat.stockLengthMm * mat.stockWidthMm);
      return utilB - utilA;
    });

    const winner = candidates[0];
    for (const pid of winner.oversizedPartIds) {
      const part = matParts.find((p) => p.id === pid);
      if (part) {
        oversizedParts.push({
          partId: part.id,
          label: part.label,
          reason: `Part (${part.lengthMm}×${part.widthMm}mm) exceeds usable sheet (${mat.stockLengthMm - 2 * trim}×${mat.stockWidthMm - 2 * trim}mm) under current grain/trim rules.`,
        });
      }
    }

    const totalUsedAreaMm2 = winner.sheets.reduce((s, sh) => s + sh.usedAreaMm2, 0);
    const totalStockAreaMm2 = winner.sheets.length * mat.stockLengthMm * mat.stockWidthMm;
    const utilizationPct =
      totalStockAreaMm2 > 0 ? Math.min(100, (totalUsedAreaMm2 / totalStockAreaMm2) * 100) : 0;

    byMaterial.push({
      material: mat,
      sheets: winner.sheets,
      totalParts: matParts.length,
      totalUsedAreaMm2,
      totalStockAreaMm2,
      utilizationPct,
      wastePct: Math.max(0, 100 - utilizationPct),
      oversizedPartIds: winner.oversizedPartIds,
    });
  }

  return { byMaterial, oversizedParts };
}

export function optimizeLinearCuts(
  blueprint: FurnitureBlueprint,
  settings: OptimizerSettings
): {
  byMaterial: MaterialLinearOptimization[];
  oversizedParts: Array<{ partId: string; label: string; reason: string }>;
} {
  const linearMaterials = blueprint.materials.filter(
    (m) => m.type === "lumber" || m.type === "metal_tube" || m.type === "steel_section"
  );
  const byMaterial: MaterialLinearOptimization[] = [];
  const oversizedParts: Array<{ partId: string; label: string; reason: string }> = [];

  const trim = Math.max(0, settings.trimMm);
  const kerf = Math.max(0, settings.kerfMm);

  for (const mat of linearMaterials) {
    const matParts = blueprint.parts.filter((p) => p.materialId === mat.id);
    if (matParts.length === 0) continue;

    const usableLen = Math.max(50, mat.stockLengthMm - 2 * trim);
    const sorted = [...matParts].sort((a, b) => b.lengthMm - a.lengthMm);

    interface BarBin {
      cursor: number;
      cuts: LinearCutSegment[];
    }
    const bins: BarBin[] = [];
    const oversizedPartIds: string[] = [];

    for (const part of sorted) {
      if (part.lengthMm > usableLen) {
        oversizedPartIds.push(part.id);
        oversizedParts.push({
          partId: part.id,
          label: part.label,
          reason: `Linear length ${part.lengthMm}mm exceeds usable bar stock (${usableLen}mm).`,
        });
        continue;
      }

      let placed = false;
      for (const bin of bins) {
        const needed = (bin.cuts.length > 0 ? kerf : 0) + part.lengthMm;
        if (bin.cursor + needed <= trim + usableLen + 0.01) {
          const start = bin.cursor + (bin.cuts.length > 0 ? kerf : 0);
          bin.cuts.push({
            partId: part.id,
            label: part.label,
            role: part.role,
            startMm: start,
            lengthMm: part.lengthMm,
          });
          bin.cursor = start + part.lengthMm;
          placed = true;
          break;
        }
      }

      if (!placed) {
        bins.push({
          cursor: trim + part.lengthMm,
          cuts: [
            {
              partId: part.id,
              label: part.label,
              role: part.role,
              startMm: trim,
              lengthMm: part.lengthMm,
            },
          ],
        });
      }
    }

    const bars: LinearBarLayout[] = bins.map((bin, idx) => {
      const usedMm = bin.cuts.reduce((s, c) => s + c.lengthMm, 0);
      const offcutMm = Math.max(0, mat.stockLengthMm - trim - bin.cursor);
      const utilizationPct = Math.min(100, (usedMm / mat.stockLengthMm) * 100);
      return {
        barIndex: idx + 1,
        materialId: mat.id,
        materialName: mat.name,
        stockLengthMm: mat.stockLengthMm,
        trimMm: trim,
        kerfMm: kerf,
        cuts: bin.cuts,
        offcutMm,
        usedMm,
        utilizationPct,
      };
    });

    const totalUsedMm = bars.reduce((s, b) => s + b.usedMm, 0);
    const totalStockMm = bars.length * mat.stockLengthMm;
    const utilizationPct =
      totalStockMm > 0 ? Math.min(100, (totalUsedMm / totalStockMm) * 100) : 0;

    byMaterial.push({
      material: mat,
      bars,
      totalParts: matParts.length,
      totalUsedMm,
      totalStockMm,
      utilizationPct,
      wastePct: Math.max(0, 100 - utilizationPct),
      oversizedPartIds,
    });
  }

  return { byMaterial, oversizedParts };
}

export function optimizeBulkMaterials(
  blueprint: FurnitureBlueprint
): MaterialBulkEstimate[] {
  const bulkMaterials = blueprint.materials.filter(
    (m) => m.type === "concrete" || m.type === "masonry"
  );
  const byMaterial: MaterialBulkEstimate[] = [];

  for (const mat of bulkMaterials) {
    const matParts = blueprint.parts.filter((p) => p.materialId === mat.id);
    if (matParts.length === 0) continue;

    const parts: BulkPartEstimate[] = matParts.map((p) => {
      const shape: PartShape = p.shape ?? "box";
      const factor =
        shape === "gable" || shape === "wedge"
          ? 0.5
          : shape === "cylinder"
          ? Math.PI / 4
          : 1.0;
      const areaM2 = ((p.lengthMm * p.widthMm) / 1_000_000) * factor;
      const volumeM3 = ((p.lengthMm * p.widthMm * p.thicknessMm) / 1_000_000_000) * factor;
      return {
        partId: p.id,
        label: p.label,
        role: p.role,
        shape,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        thicknessMm: p.thicknessMm,
        areaM2,
        volumeM3,
      };
    });

    const totalAreaM2 = parts.reduce((s, p) => s + p.areaM2, 0);
    const totalVolumeM3 = parts.reduce((s, p) => s + p.volumeM3, 0);
    const billingUnit: "m³" | "m²" = mat.type === "concrete" ? "m³" : "m²";
    const unitsRequired =
      billingUnit === "m³"
        ? Math.max(0.5, Math.ceil(totalVolumeM3 * 2) / 2)
        : Math.max(1, Math.ceil(totalAreaM2));

    byMaterial.push({
      material: mat,
      parts,
      totalParts: parts.length,
      totalAreaM2,
      totalVolumeM3,
      billingUnit,
      unitsRequired,
    });
  }

  return byMaterial;
}

export function optimizeCutList(
  blueprint: FurnitureBlueprint,
  settings: OptimizerSettings = { kerfMm: 3.2, trimMm: 5, respectGrain: true }
): CutListOptimizationResult {
  const sheetRes = optimizeSheetCuts(blueprint, settings);
  const linearRes = optimizeLinearCuts(blueprint, settings);
  const bulkByMaterial = optimizeBulkMaterials(blueprint);

  const totalSheets = sheetRes.byMaterial.reduce((s, m) => s + m.sheets.length, 0);
  const totalLinearBars = linearRes.byMaterial.reduce((s, m) => s + m.bars.length, 0);

  const totalSheetUsed = sheetRes.byMaterial.reduce((s, m) => s + m.totalUsedAreaMm2, 0);
  const totalSheetStock = sheetRes.byMaterial.reduce((s, m) => s + m.totalStockAreaMm2, 0);
  const overallSheetEfficiencyPct =
    totalSheetStock > 0 ? Math.min(100, (totalSheetUsed / totalSheetStock) * 100) : 100;

  const totalLinearUsed = linearRes.byMaterial.reduce((s, m) => s + m.totalUsedMm, 0);
  const totalLinearStock = linearRes.byMaterial.reduce((s, m) => s + m.totalStockMm, 0);
  const overallLinearEfficiencyPct =
    totalLinearStock > 0 ? Math.min(100, (totalLinearUsed / totalLinearStock) * 100) : 100;

  return {
    settings,
    sheetsByMaterial: sheetRes.byMaterial,
    linearByMaterial: linearRes.byMaterial,
    bulkByMaterial,
    totalSheets,
    totalLinearBars,
    overallSheetEfficiencyPct,
    overallLinearEfficiencyPct,
    oversizedParts: [...sheetRes.oversizedParts, ...linearRes.oversizedParts],
  };
}

