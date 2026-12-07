import type {
  FurnitureBlueprint,
  GrainDirection,
  JointType,
  Material,
} from "@/types/furniture";
import type { CutListOptimizationResult } from "@/lib/cutListOptimizer";

export interface StockLineItem {
  materialId: string;
  materialName: string;
  type: Material["type"];
  stockDimensions: string;
  thicknessMm: number;
  unitsRequired: number;
  unitLabel: "sheets" | "lengths";
  utilizationPct: number;
  unitPrice: number;
  subtotalCost: number;
  colorHex: string;
}

export interface EdgeBandingLineItem {
  materialId: string;
  materialName: string;
  thicknessMm: number;
  netMeters: number;
  recommendedMeters: number;
  bandedPartCount: number;
}

export interface HardwareLineItem {
  key: string;
  jointType: JointType;
  fastenerSpec: string;
  totalQuantity: number;
  connectionCount: number;
  notes: string[];
}

export interface PartScheduleRow {
  partId: string;
  label: string;
  role: string;
  materialId: string;
  materialName: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  grainDirection: GrainDirection;
  edgeBandingSummary: string;
  edgeBandingMm: number;
  assemblyStep: number;
}

export interface BillOfMaterials {
  stockItems: StockLineItem[];
  edgeBanding: EdgeBandingLineItem[];
  totalEdgeBandingMeters: number;
  hardware: HardwareLineItem[];
  totalFasteners: number;
  partsSchedule: PartScheduleRow[];
  estimatedMaterialCost: number;
  estimatedHardwareCost: number;
  estimatedTotalCost: number;
}

const DEFAULT_UNIT_PRICES: Record<Material["type"], number> = {
  sheet: 85,
  lumber: 32,
  metal_tube: 34,
};

const FASTENER_UNIT_COST: Record<JointType, number> = {
  pocket_screw: 0.14,
  wood_dowel: 0.08,
  butt_screw: 0.1,
  l_bracket: 1.65,
  dado: 0.0,
  cam_lock: 0.55,
};

export function computeBOM(
  blueprint: FurnitureBlueprint,
  cutResult: CutListOptimizationResult,
  priceOverrides: Record<string, number> = {}
): BillOfMaterials {
  const materialMap = new Map(blueprint.materials.map((m) => [m.id, m]));
  const stockItems: StockLineItem[] = [];

  for (const sheetOpt of cutResult.sheetsByMaterial) {
    const m = sheetOpt.material;
    const unitPrice =
      priceOverrides[m.id] ?? m.pricePerStockUnit ?? DEFAULT_UNIT_PRICES[m.type];
    const unitsRequired = sheetOpt.sheets.length;
    stockItems.push({
      materialId: m.id,
      materialName: m.name,
      type: m.type,
      stockDimensions: `${m.stockLengthMm} × ${m.stockWidthMm} × ${m.thicknessMm} mm`,
      thicknessMm: m.thicknessMm,
      unitsRequired,
      unitLabel: "sheets",
      utilizationPct: sheetOpt.utilizationPct,
      unitPrice,
      subtotalCost: unitsRequired * unitPrice,
      colorHex: m.colorHex,
    });
  }

  for (const linOpt of cutResult.linearByMaterial) {
    const m = linOpt.material;
    const unitPrice =
      priceOverrides[m.id] ?? m.pricePerStockUnit ?? DEFAULT_UNIT_PRICES[m.type];
    const unitsRequired = linOpt.bars.length;
    stockItems.push({
      materialId: m.id,
      materialName: m.name,
      type: m.type,
      stockDimensions: `${m.stockLengthMm} mm × (${m.stockWidthMm} × ${m.thicknessMm} mm)`,
      thicknessMm: m.thicknessMm,
      unitsRequired,
      unitLabel: "lengths",
      utilizationPct: linOpt.utilizationPct,
      unitPrice,
      subtotalCost: unitsRequired * unitPrice,
      colorHex: m.colorHex,
    });
  }

  // Edge banding & Parts schedule
  const ebByMat = new Map<
    string,
    { mm: number; count: number; material: Material }
  >();
  const partsSchedule: PartScheduleRow[] = [];

  for (const part of blueprint.parts) {
    const mat = materialMap.get(part.materialId);
    const matName = mat?.name ?? part.materialId;

    const edges: string[] = [];
    let ebMm = 0;
    if (part.edgeBanding.top) {
      edges.push("T");
      ebMm += part.lengthMm;
    }
    if (part.edgeBanding.bottom) {
      edges.push("B");
      ebMm += part.lengthMm;
    }
    if (part.edgeBanding.left) {
      edges.push("L");
      ebMm += part.widthMm;
    }
    if (part.edgeBanding.right) {
      edges.push("R");
      ebMm += part.widthMm;
    }

    if (ebMm > 0 && mat) {
      const existing = ebByMat.get(mat.id) ?? { mm: 0, count: 0, material: mat };
      existing.mm += ebMm;
      existing.count += 1;
      ebByMat.set(mat.id, existing);
    }

    partsSchedule.push({
      partId: part.id,
      label: part.label,
      role: part.role,
      materialId: part.materialId,
      materialName: matName,
      lengthMm: part.lengthMm,
      widthMm: part.widthMm,
      thicknessMm: part.thicknessMm,
      grainDirection: part.grainDirection,
      edgeBandingSummary: edges.length > 0 ? edges.join("·") : "None",
      edgeBandingMm: ebMm,
      assemblyStep: part.assemblyStep,
    });
  }

  const edgeBanding: EdgeBandingLineItem[] = Array.from(ebByMat.values()).map(
    ({ mm, count, material }) => {
      const netMeters = mm / 1000;
      return {
        materialId: material.id,
        materialName: material.name,
        thicknessMm: material.thicknessMm,
        netMeters,
        recommendedMeters: netMeters * 1.12,
        bandedPartCount: count,
      };
    }
  );

  const totalEdgeBandingMeters = edgeBanding.reduce(
    (sum, item) => sum + item.netMeters,
    0
  );

  // Hardware & Fasteners aggregation
  const hwMap = new Map<string, HardwareLineItem>();
  for (const conn of blueprint.connections) {
    const key = `${conn.jointType}::${conn.fastenerSpec.trim().toLowerCase()}`;
    const existing = hwMap.get(key);
    if (existing) {
      existing.totalQuantity += conn.quantity;
      existing.connectionCount += 1;
      if (conn.notes && !existing.notes.includes(conn.notes)) {
        existing.notes.push(conn.notes);
      }
    } else {
      hwMap.set(key, {
        key,
        jointType: conn.jointType,
        fastenerSpec: conn.fastenerSpec,
        totalQuantity: conn.quantity,
        connectionCount: 1,
        notes: conn.notes ? [conn.notes] : [],
      });
    }
  }

  const hardware = Array.from(hwMap.values()).sort(
    (a, b) => b.totalQuantity - a.totalQuantity
  );
  const totalFasteners = hardware.reduce((s, h) => s + h.totalQuantity, 0);

  const estimatedMaterialCost = stockItems.reduce(
    (s, item) => s + item.subtotalCost,
    0
  );
  const estimatedHardwareCost =
    hardware.reduce(
      (s, h) => s + h.totalQuantity * (FASTENER_UNIT_COST[h.jointType] ?? 0.2),
      0
    ) +
    totalEdgeBandingMeters * 1.1;

  return {
    stockItems,
    edgeBanding,
    totalEdgeBandingMeters,
    hardware,
    totalFasteners,
    partsSchedule,
    estimatedMaterialCost,
    estimatedHardwareCost,
    estimatedTotalCost: estimatedMaterialCost + estimatedHardwareCost,
  };
}
