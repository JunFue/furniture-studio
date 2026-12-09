import type {
  FastenerDetail,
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
  unitLabel: "sheets" | "lengths" | "m³" | "m²";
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
  fastenerDetail?: FastenerDetail;
  kitBreakdown?: string;
}

export interface FastenerBreakdown {
  bolts: number;
  nuts: number;
  washers: number;
  rivets: number;
  screws: number;
  other: number;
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
  fastenerBreakdown: FastenerBreakdown;
  partsSchedule: PartScheduleRow[];
  estimatedMaterialCost: number;
  estimatedHardwareCost: number;
  estimatedTotalCost: number;
}

const DEFAULT_UNIT_PRICES: Record<Material["type"], number> = {
  sheet: 85,
  lumber: 32,
  metal_tube: 34,
  paper_sheet: 1.8,
  steel_section: 240,
  concrete: 155,
  glass: 145,
  masonry: 95,
};

const FASTENER_UNIT_COST: Record<JointType, number> = {
  pocket_screw: 0.14,
  wood_dowel: 0.08,
  butt_screw: 0.1,
  l_bracket: 1.65,
  dado: 0.0,
  cam_lock: 0.55,
  glue_tab: 0.04,
  fold_crease: 0.0,
  slot_tab: 0.0,
  bolted_gusset: 6.5,
  weld: 3.5,
  base_plate: 28.0,
  framing_nail: 0.06,
  joist_hanger: 4.2,
  anchor_bolt: 3.25,
  mortar: 0.45,
  glazing_seal: 1.25,
  hex_bolt: 2.4,
  rivet: 1.35,
  self_drilling_screw: 0.28,
  splice_plate: 18.0,
};

function formatKitBreakdown(qty: number, jointType: JointType, detail?: FastenerDetail): string | undefined {
  if (!detail) {
    if (jointType === "hex_bolt" || jointType === "bolted_gusset" || jointType === "splice_plate") {
      return `${qty} bolts · ${qty} hex nuts · ${qty * 2} washers`;
    }
    if (jointType === "base_plate" || jointType === "anchor_bolt") {
      return `${qty} anchor bolts · ${qty} hex nuts · ${qty} washers`;
    }
    if (jointType === "rivet") {
      return `${qty} structural rivets`;
    }
    if (jointType === "self_drilling_screw") {
      return `${qty} hex-washer screws`;
    }
    return undefined;
  }

  if (detail.kind === "hex_bolt_nut" || detail.kind === "anchor_bolt_nut") {
    const parts = [`${qty} ${detail.kind === "anchor_bolt_nut" ? "anchor bolts" : "bolts"}`];
    if (detail.includeNut !== false) parts.push(`${qty} hex nuts`);
    if (detail.includeWasher !== false) {
      const wCount = detail.kind === "anchor_bolt_nut" ? qty : qty * 2;
      parts.push(`${wCount} washers`);
    }
    return parts.join(" · ");
  }
  if (detail.kind === "rivet") {
    return `${qty} structural rivets`;
  }
  if (detail.kind === "hex_screw") {
    return detail.includeWasher !== false
      ? `${qty} hex screws · ${qty} washers`
      : `${qty} hex screws`;
  }
  return undefined;
}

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

  for (const bulkOpt of cutResult.bulkByMaterial) {
    const m = bulkOpt.material;
    const unitPrice =
      priceOverrides[m.id] ?? m.pricePerStockUnit ?? DEFAULT_UNIT_PRICES[m.type];
    const unitsRequired = bulkOpt.unitsRequired;
    stockItems.push({
      materialId: m.id,
      materialName: m.name,
      type: m.type,
      stockDimensions:
        m.type === "concrete"
          ? `Cast ${m.thicknessMm}mm thick (Ready-Mix)`
          : `${m.thicknessMm}mm Wall Masonry`,
      thicknessMm: m.thicknessMm,
      unitsRequired,
      unitLabel: bulkOpt.billingUnit,
      utilizationPct: 95,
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

  // Hardware & Fasteners aggregation + Steel Fastener Kit Breakdown
  const hwMap = new Map<string, HardwareLineItem>();
  const fastenerBreakdown: FastenerBreakdown = {
    bolts: 0,
    nuts: 0,
    washers: 0,
    rivets: 0,
    screws: 0,
    other: 0,
  };

  for (const conn of blueprint.connections) {
    const qty = conn.quantity;
    const d = conn.fastenerDetail;
    const kind = d?.kind;

    if (kind === "hex_bolt_nut" || kind === "anchor_bolt_nut") {
      fastenerBreakdown.bolts += qty;
      if (d?.includeNut !== false) fastenerBreakdown.nuts += qty;
      if (d?.includeWasher !== false) {
        fastenerBreakdown.washers += kind === "anchor_bolt_nut" ? qty : qty * 2;
      }
    } else if (kind === "rivet") {
      fastenerBreakdown.rivets += qty;
    } else if (kind === "hex_screw" || kind === "wood_screw") {
      fastenerBreakdown.screws += qty;
      if (kind === "hex_screw" && d?.includeWasher !== false) {
        fastenerBreakdown.washers += qty;
      }
    } else if (
      conn.jointType === "hex_bolt" ||
      conn.jointType === "bolted_gusset" ||
      conn.jointType === "splice_plate"
    ) {
      fastenerBreakdown.bolts += qty;
      fastenerBreakdown.nuts += qty;
      fastenerBreakdown.washers += qty * 2;
    } else if (conn.jointType === "base_plate" || conn.jointType === "anchor_bolt") {
      fastenerBreakdown.bolts += qty;
      fastenerBreakdown.nuts += qty;
      fastenerBreakdown.washers += qty;
    } else if (conn.jointType === "rivet") {
      fastenerBreakdown.rivets += qty;
    } else if (
      conn.jointType === "self_drilling_screw" ||
      conn.jointType === "pocket_screw" ||
      conn.jointType === "butt_screw"
    ) {
      fastenerBreakdown.screws += qty;
    } else {
      fastenerBreakdown.other += qty;
    }

    const key = `${conn.jointType}::${conn.fastenerSpec.trim().toLowerCase()}`;
    const existing = hwMap.get(key);
    if (existing) {
      existing.totalQuantity += qty;
      existing.connectionCount += 1;
      if (!existing.fastenerDetail && d) existing.fastenerDetail = d;
      existing.kitBreakdown = formatKitBreakdown(
        existing.totalQuantity,
        existing.jointType,
        existing.fastenerDetail
      );
      if (conn.notes && !existing.notes.includes(conn.notes)) {
        existing.notes.push(conn.notes);
      }
    } else {
      hwMap.set(key, {
        key,
        jointType: conn.jointType,
        fastenerSpec: conn.fastenerSpec,
        totalQuantity: qty,
        connectionCount: 1,
        notes: conn.notes ? [conn.notes] : [],
        ...(d ? { fastenerDetail: d } : {}),
        kitBreakdown: formatKitBreakdown(qty, conn.jointType, d),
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
    fastenerBreakdown,
    partsSchedule,
    estimatedMaterialCost,
    estimatedHardwareCost,
    estimatedTotalCost: estimatedMaterialCost + estimatedHardwareCost,
  };
}
