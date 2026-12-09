import { z } from "zod";

export const UnitSchema = z.enum(["mm", "cm", "m", "in", "ft"]);
export type Unit = z.infer<typeof UnitSchema>;

export const BuildCategorySchema = z.enum([
  "furniture",
  "paper_craft",
  "steel_structure",
  "building",
  "general",
]);
export type BuildCategory = z.infer<typeof BuildCategorySchema>;

export const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const MaterialTypeSchema = z.enum([
  "sheet",
  "lumber",
  "metal_tube",
  "paper_sheet",
  "steel_section",
  "concrete",
  "glass",
  "masonry",
]);
export type MaterialType = z.infer<typeof MaterialTypeSchema>;

export const PartShapeSchema = z.enum([
  "box",
  "i_beam",
  "cylinder",
  "gable",
  "wedge",
]);
export type PartShape = z.infer<typeof PartShapeSchema>;

export const GrainDirectionSchema = z.enum(["length", "width", "none"]);
export type GrainDirection = z.infer<typeof GrainDirectionSchema>;

export const JointTypeSchema = z.enum([
  "pocket_screw",
  "wood_dowel",
  "butt_screw",
  "l_bracket",
  "dado",
  "cam_lock",
  "glue_tab",
  "fold_crease",
  "slot_tab",
  "bolted_gusset",
  "weld",
  "base_plate",
  "framing_nail",
  "joist_hanger",
  "anchor_bolt",
  "mortar",
  "glazing_seal",
  "hex_bolt",
  "rivet",
  "self_drilling_screw",
  "splice_plate",
]);
export type JointType = z.infer<typeof JointTypeSchema>;

export const FastenerKindSchema = z.enum([
  "hex_bolt_nut",
  "anchor_bolt_nut",
  "rivet",
  "hex_screw",
  "wood_screw",
  "dowel",
  "weld_bead",
]);
export type FastenerKind = z.infer<typeof FastenerKindSchema>;

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const FastenerDetailSchema = z.object({
  kind: FastenerKindSchema,
  diameterMm: z.number().positive(),
  lengthMm: z.number().positive(),
  grade: z.string().optional(),
  includeNut: z.boolean().optional(),
  includeWasher: z.boolean().optional(),
  axis: Vec3Schema.optional(),
  plateSizeMm: Vec3Schema.optional(),
});
export type FastenerDetail = z.infer<typeof FastenerDetailSchema>;

export const MetadataSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  category: BuildCategorySchema.optional(),
  overallWidthMm: z.number().positive(),
  overallDepthMm: z.number().positive(),
  overallHeightMm: z.number().positive(),
  units: UnitSchema,
  difficulty: DifficultySchema,
  inferredScaleNote: z.string().optional(),
});
export type BlueprintMetadata = z.infer<typeof MetadataSchema>;

export const MaterialSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: MaterialTypeSchema,
  thicknessMm: z.number().positive(),
  stockWidthMm: z.number().positive(),
  stockLengthMm: z.number().positive(),
  colorHex: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Must be 6-digit hex color"),
  woodGrain: z.boolean(),
  pricePerStockUnit: z.number().nonnegative().optional(),
});
export type Material = z.infer<typeof MaterialSchema>;

export const EdgeBandingSchema = z.object({
  top: z.boolean(),
  bottom: z.boolean(),
  left: z.boolean(),
  right: z.boolean(),
});
export type EdgeBanding = z.infer<typeof EdgeBandingSchema>;

export const PartSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  role: z.string().min(1),
  materialId: z.string().min(1),
  shape: PartShapeSchema.optional(),
  lengthMm: z.number().positive(),
  widthMm: z.number().positive(),
  thicknessMm: z.number().positive(),
  position: Vec3Schema,
  rotation: Vec3Schema,
  grainDirection: GrainDirectionSchema,
  edgeBanding: EdgeBandingSchema,
  assemblyStep: z.number().int().min(1),
});
export type Part = z.infer<typeof PartSchema>;

export const ConnectionSchema = z.object({
  id: z.string().min(1),
  partAId: z.string().min(1),
  partBId: z.string().min(1),
  jointType: JointTypeSchema,
  fastenerSpec: z.string().min(1),
  quantity: z.number().int().min(1),
  anchorPoints: z.array(Vec3Schema),
  notes: z.string(),
  fastenerDetail: FastenerDetailSchema.optional(),
});
export type Connection = z.infer<typeof ConnectionSchema>;

export const AssemblyStepSchema = z.object({
  stepNumber: z.number().int().min(1),
  title: z.string().min(1),
  instruction: z.string().min(1),
  partIds: z.array(z.string()),
});
export type AssemblyStep = z.infer<typeof AssemblyStepSchema>;

export const FurnitureBlueprintSchema = z.object({
  metadata: MetadataSchema,
  materials: z.array(MaterialSchema).min(1),
  parts: z.array(PartSchema).min(1),
  connections: z.array(ConnectionSchema),
  assemblySteps: z.array(AssemblyStepSchema).min(1),
});
export type FurnitureBlueprint = z.infer<typeof FurnitureBlueprintSchema>;

export interface ScaleAnchor {
  widthMm?: number;
  depthMm?: number;
  heightMm?: number;
}

export interface OptimizerSettings {
  kerfMm: number;
  trimMm: number;
  respectGrain: boolean;
}

export interface ReferenceImageData {
  dataUrl: string;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
  originalSizeKb: number;
  compressedSizeKb: number;
}

export interface PromptHistoryItem {
  id: string;
  timestamp: string;
  mode: "generate" | "refine" | "preset";
  prompt: string;
  hasImage: boolean;
  scaleAnchor?: ScaleAnchor;
  blueprintName: string;
  engine?: "gemini" | "local_parametric" | "preset";
  repaired?: boolean;
}

export interface SavedProjectVersionSummary {
  id: string;
  versionNumber: number;
  label: string;
  prompt?: string;
  engine?: string;
  blueprint: FurnitureBlueprint;
  validationErrors: number;
  validationWarnings: number;
  createdAt: string;
}

export interface SavedProject {
  id: string;
  localId?: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  blueprint: FurnitureBlueprint;
  referenceImageDataUrl?: string;
  referenceImagePath?: string;
  scaleAnchor?: ScaleAnchor;
  history: PromptHistoryItem[];
  storageMode?: "local" | "cloud";
  versionCount?: number;
  versions?: SavedProjectVersionSummary[];
}

export type ValidationSeverity = "error" | "warning" | "info";

export type ValidationIssueType =
  | "floating_part"
  | "collision"
  | "unsupported_span"
  | "floor_penetration"
  | "invalid_reference"
  | "invalid_dimension"
  | "dado_engagement";

export interface ValidationIssue {
  id: string;
  severity: ValidationSeverity;
  type: ValidationIssueType;
  title: string;
  message: string;
  partIds: string[];
  suggestion?: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
  summary: {
    errors: number;
    warnings: number;
    infos: number;
    groundedPartCount: number;
    totalPartCount: number;
  };
}

export type PresetKey =
  | "bookshelf"
  | "study_desk"
  | "tv_console"
  | "bedside_table"
  | "storage_cabinet"
  | "paper_cottage"
  | "paper_lantern"
  | "steel_portal_frame"
  | "timber_cabin_house"
  | "modern_glass_pavilion";

export function mmToIn(mm: number): number {
  return mm / 25.4;
}

export function inToMm(inches: number): number {
  return inches * 25.4;
}

export function mmToCm(mm: number): number {
  return mm / 10;
}

export function mmToM(mm: number): number {
  return mm / 1000;
}

export function mmToFt(mm: number): number {
  return mm / 304.8;
}

export function formatDim(mm: number, unit: Unit, decimals?: number): string {
  if (unit === "in") {
    const val = mmToIn(mm);
    return `${val.toFixed(decimals ?? 2)} in`;
  }
  if (unit === "ft") {
    const val = mmToFt(mm);
    return `${val.toFixed(decimals ?? 2)} ft`;
  }
  if (unit === "cm") {
    const val = mmToCm(mm);
    return `${val.toFixed(decimals ?? 1)} cm`;
  }
  if (unit === "m") {
    const val = mmToM(mm);
    return `${val.toFixed(decimals ?? 2)} m`;
  }
  const d = decimals ?? (Math.abs(mm - Math.round(mm)) < 0.05 ? 0 : 1);
  return `${mm.toFixed(d)} mm`;
}

export function formatDimNumber(mm: number, unit: Unit): string {
  if (unit === "in") {
    return `${mmToIn(mm).toFixed(2)}"`;
  }
  if (unit === "ft") {
    return `${mmToFt(mm).toFixed(2)}'`;
  }
  if (unit === "cm") {
    return `${mmToCm(mm).toFixed(1)}`;
  }
  if (unit === "m") {
    return `${mmToM(mm).toFixed(2)}`;
  }
  const d = Math.abs(mm - Math.round(mm)) < 0.05 ? 0 : 1;
  return `${mm.toFixed(d)}`;
}

function toVec3(val: unknown, fallback: Vec3 = [0, 0, 0]): Vec3 {
  if (Array.isArray(val) && val.length >= 3) {
    const x = Number(val[0]);
    const y = Number(val[1]);
    const z = Number(val[2]);
    return [
      Number.isFinite(x) ? x : fallback[0],
      Number.isFinite(y) ? y : fallback[1],
      Number.isFinite(z) ? z : fallback[2],
    ];
  }
  return fallback;
}

function normalizeAngleRad(val: number): number {
  if (!Number.isFinite(val)) return 0;
  // Defensive: if the AI accidentally outputs degrees (e.g. 90, -90, 180), convert to radians
  if (Math.abs(val) > 6.3) {
    return (val * Math.PI) / 180;
  }
  return val;
}

function normalizeHex(val: unknown): string {
  if (typeof val !== "string") return "#D4B483";
  let s = val.trim();
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toUpperCase();
  return "#D4B483";
}

function normalizeUnit(val: unknown): Unit {
  const u = String(val ?? "mm").toLowerCase().trim();
  if (u === "in" || u === "inch" || u === "inches") return "in";
  if (u === "ft" || u === "feet" || u === "foot") return "ft";
  if (u === "cm") return "cm";
  if (u === "m" || u === "meter" || u === "meters") return "m";
  return "mm";
}

function normalizeCategory(val: unknown): BuildCategory | undefined {
  if (val === undefined || val === null) return undefined;
  const c = String(val).toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (c === "furniture") return "furniture";
  if (c === "paper_craft" || c === "papercraft" || c === "origami" || c === "paper") {
    return "paper_craft";
  }
  if (
    c === "steel_structure" ||
    c === "steel" ||
    c === "metal" ||
    c === "truss" ||
    c === "steel_frame"
  ) {
    return "steel_structure";
  }
  if (c === "building" || c === "house" || c === "architecture" || c === "cabin") {
    return "building";
  }
  if (c === "general") return "general";
  return undefined;
}

function normalizeMaterialType(val: unknown): MaterialType {
  const t = String(val ?? "sheet").toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (
    t === "paper_sheet" ||
    t === "cardstock" ||
    t === "cardboard" ||
    t === "paper" ||
    t === "foamboard" ||
    t === "vellum"
  ) {
    return "paper_sheet";
  }
  if (
    t === "steel_section" ||
    t === "i_beam" ||
    t === "ibeam" ||
    t === "h_beam" ||
    t === "steel_beam" ||
    t === "structural_steel" ||
    t === "steel"
  ) {
    return "steel_section";
  }
  if (t === "metal_tube" || t === "tube" || t === "pipe" || t === "rhs" || t === "shs") {
    return "metal_tube";
  }
  if (t === "concrete" || t === "slab" || t === "cement" || t === "foundation") {
    return "concrete";
  }
  if (t === "glass" || t === "window" || t === "acrylic" || t === "glazing") {
    return "glass";
  }
  if (t === "masonry" || t === "brick" || t === "block" || t === "stone" || t === "cmu") {
    return "masonry";
  }
  if (
    t === "lumber" ||
    t === "timber" ||
    t === "wood" ||
    t === "stud" ||
    t === "framing" ||
    t === "beam"
  ) {
    return "lumber";
  }
  return "sheet";
}

function defaultStockDimensionsForType(matType: MaterialType): {
  stockWidthMm: number;
  stockLengthMm: number;
  defaultThicknessMm: number;
} {
  switch (matType) {
    case "paper_sheet":
      return { stockWidthMm: 210, stockLengthMm: 297, defaultThicknessMm: 0.8 };
    case "steel_section":
      return { stockWidthMm: 150, stockLengthMm: 6000, defaultThicknessMm: 150 };
    case "metal_tube":
      return { stockWidthMm: 40, stockLengthMm: 3000, defaultThicknessMm: 40 };
    case "lumber":
      return { stockWidthMm: 40, stockLengthMm: 2400, defaultThicknessMm: 40 };
    case "concrete":
      return { stockWidthMm: 1000, stockLengthMm: 1000, defaultThicknessMm: 200 };
    case "glass":
      return { stockWidthMm: 1200, stockLengthMm: 2400, defaultThicknessMm: 12 };
    case "masonry":
      return { stockWidthMm: 1200, stockLengthMm: 2400, defaultThicknessMm: 200 };
    case "sheet":
    default:
      return { stockWidthMm: 1220, stockLengthMm: 2440, defaultThicknessMm: 18 };
  }
}

function normalizePartShape(val: unknown): PartShape | undefined {
  if (val === undefined || val === null) return undefined;
  const s = String(val).toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (s === "box" || s === "panel" || s === "board" || s === "rect") return "box";
  if (s === "i_beam" || s === "ibeam" || s === "h_beam" || s === "hbeam" || s === "wide_flange") {
    return "i_beam";
  }
  if (s === "cylinder" || s === "pipe" || s === "round" || s === "column" || s === "tube") {
    return "cylinder";
  }
  if (s === "gable" || s === "triangle" || s === "triangular" || s === "prism") {
    return "gable";
  }
  if (s === "wedge" || s === "right_triangle" || s === "ramp") {
    return "wedge";
  }
  return "box";
}

function normalizeJointType(val: unknown): JointType {
  const jt = String(val ?? "pocket_screw").toLowerCase().trim().replace(/[\s-]+/g, "_");
  const validJoints = new Set<JointType>([
    "pocket_screw",
    "wood_dowel",
    "butt_screw",
    "l_bracket",
    "dado",
    "cam_lock",
    "glue_tab",
    "fold_crease",
    "slot_tab",
    "bolted_gusset",
    "weld",
    "base_plate",
    "framing_nail",
    "joist_hanger",
    "anchor_bolt",
    "mortar",
    "glazing_seal",
    "hex_bolt",
    "rivet",
    "self_drilling_screw",
    "splice_plate",
  ]);
  if (validJoints.has(jt as JointType)) return jt as JointType;
  if (jt.includes("glue") || jt.includes("adhesive") || jt === "tab") return "glue_tab";
  if (jt.includes("fold") || jt.includes("score") || jt.includes("crease")) return "fold_crease";
  if (jt.includes("slot")) return "slot_tab";
  if (jt.includes("rivet")) return "rivet";
  if (jt.includes("tek") || jt.includes("self_drilling") || jt.includes("self_tapping") || jt.includes("metal_screw") || jt.includes("steel_screw")) {
    return "self_drilling_screw";
  }
  if (jt.includes("hex_bolt") || jt.includes("through_bolt") || jt.includes("high_strength_bolt")) {
    return "hex_bolt";
  }
  if (jt.includes("splice") || jt.includes("end_plate") || jt.includes("haunch")) {
    return "splice_plate";
  }
  if (jt.includes("gusset") || jt.includes("moment") || jt.includes("bolt")) return "bolted_gusset";
  if (jt.includes("weld")) return "weld";
  if (jt.includes("base_plate") || jt.includes("baseplate")) return "base_plate";
  if (jt.includes("nail")) return "framing_nail";
  if (jt.includes("hanger")) return "joist_hanger";
  if (jt.includes("anchor")) return "anchor_bolt";
  if (jt.includes("mortar") || jt.includes("grout")) return "mortar";
  if (jt.includes("glaz") || jt.includes("silicone") || jt.includes("seal")) return "glazing_seal";
  return "pocket_screw";
}

function normalizeFastenerKind(val: unknown): FastenerKind {
  const k = String(val ?? "hex_bolt_nut").toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (k === "anchor_bolt_nut" || k.includes("anchor")) return "anchor_bolt_nut";
  if (k === "rivet" || k.includes("rivet")) return "rivet";
  if (k === "hex_screw" || k.includes("tek") || k.includes("self_drilling")) return "hex_screw";
  if (k === "wood_screw") return "wood_screw";
  if (k === "dowel") return "dowel";
  if (k === "weld_bead" || k.includes("weld")) return "weld_bead";
  return "hex_bolt_nut";
}

function normalizeFastenerDetail(raw: unknown): FastenerDetail | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const d = raw as Record<string, unknown>;
  const diameterMm = Math.max(2, Number(d.diameterMm) || 16);
  const lengthMm = Math.max(4, Number(d.lengthMm) || 40);
  const grade = typeof d.grade === "string" && d.grade.trim() ? d.grade.trim() : undefined;
  const axis = Array.isArray(d.axis) && d.axis.length >= 3 ? toVec3(d.axis, [0, 1, 0]) : undefined;
  let plateSizeMm: Vec3 | undefined;
  if (Array.isArray(d.plateSizeMm) && d.plateSizeMm.length >= 3) {
    const p = toVec3(d.plateSizeMm, [100, 100, 12]);
    if (p[0] > 0 && p[1] > 0 && p[2] > 0) plateSizeMm = p;
  }
  return {
    kind: normalizeFastenerKind(d.kind),
    diameterMm,
    lengthMm,
    ...(grade ? { grade } : {}),
    ...(typeof d.includeNut === "boolean" ? { includeNut: d.includeNut } : {}),
    ...(typeof d.includeWasher === "boolean" ? { includeWasher: d.includeWasher } : {}),
    ...(axis ? { axis } : {}),
    ...(plateSizeMm ? { plateSizeMm } : {}),
  };
}

/**
 * Defensively normalizes raw JSON returned by an LLM before strict Zod parsing.
 */
export function normalizeRawBlueprint(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = structuredClone(raw) as Record<string, unknown>;

  if (obj.metadata && typeof obj.metadata === "object") {
    const m = obj.metadata as Record<string, unknown>;
    const diff = String(m.difficulty ?? "intermediate").toLowerCase();
    m.difficulty =
      diff === "beginner" || diff === "intermediate" || diff === "advanced"
        ? diff
        : "intermediate";
    m.units = normalizeUnit(m.units);
    const cat = normalizeCategory(m.category);
    if (cat) {
      m.category = cat;
    } else {
      delete m.category;
    }
    m.overallWidthMm = Math.max(10, Number(m.overallWidthMm) || 800);
    m.overallDepthMm = Math.max(10, Number(m.overallDepthMm) || 400);
    m.overallHeightMm = Math.max(10, Number(m.overallHeightMm) || 750);
    if (m.inferredScaleNote !== undefined && m.inferredScaleNote !== null) {
      const note = String(m.inferredScaleNote).trim();
      if (note.length > 0) m.inferredScaleNote = note;
      else delete m.inferredScaleNote;
    } else {
      delete m.inferredScaleNote;
    }
  }

  if (Array.isArray(obj.materials)) {
    obj.materials = obj.materials.map((mat, idx) => {
      const item = (mat && typeof mat === "object" ? mat : {}) as Record<string, unknown>;
      const matType = normalizeMaterialType(item.type);
      const defaults = defaultStockDimensionsForType(matType);
      const defaultWoodGrain = matType === "sheet" || matType === "lumber";
      return {
        id: String(item.id || `mat-${idx + 1}`),
        name: String(item.name || `Material ${idx + 1}`),
        type: matType,
        thicknessMm: Math.max(0.2, Number(item.thicknessMm) || defaults.defaultThicknessMm),
        stockWidthMm: Math.max(10, Number(item.stockWidthMm) || defaults.stockWidthMm),
        stockLengthMm: Math.max(50, Number(item.stockLengthMm) || defaults.stockLengthMm),
        colorHex: normalizeHex(item.colorHex),
        woodGrain: typeof item.woodGrain === "boolean" ? item.woodGrain : defaultWoodGrain,
        pricePerStockUnit:
          item.pricePerStockUnit !== undefined && Number.isFinite(Number(item.pricePerStockUnit))
            ? Math.max(0, Number(item.pricePerStockUnit))
            : undefined,
      };
    });
  }

  if (Array.isArray(obj.parts)) {
    obj.parts = obj.parts.map((part, idx) => {
      const p = (part && typeof part === "object" ? part : {}) as Record<string, unknown>;
      const rot = toVec3(p.rotation, [0, 0, 0]);
      const grain = String(p.grainDirection ?? "length").toLowerCase();
      const eb = (p.edgeBanding && typeof p.edgeBanding === "object"
        ? p.edgeBanding
        : {}) as Record<string, unknown>;
      const shape = normalizePartShape(p.shape);
      return {
        id: String(p.id || `part-${idx + 1}`),
        label: String(p.label || `Part ${idx + 1}`),
        role: String(p.role || "panel"),
        materialId: String(p.materialId || "mat-1"),
        ...(shape ? { shape } : {}),
        lengthMm: Math.max(1, Number(p.lengthMm) || 100),
        widthMm: Math.max(1, Number(p.widthMm) || 100),
        thicknessMm: Math.max(0.2, Number(p.thicknessMm) || 18),
        position: toVec3(p.position, [0, 9, 0]),
        rotation: [
          normalizeAngleRad(rot[0]),
          normalizeAngleRad(rot[1]),
          normalizeAngleRad(rot[2]),
        ],
        grainDirection:
          grain === "length" || grain === "width" || grain === "none" ? grain : "length",
        edgeBanding: {
          top: Boolean(eb.top),
          bottom: Boolean(eb.bottom),
          left: Boolean(eb.left),
          right: Boolean(eb.right),
        },
        assemblyStep: Math.max(1, Math.round(Number(p.assemblyStep) || 1)),
      };
    });
  }

  if (Array.isArray(obj.connections)) {
    obj.connections = obj.connections.map((conn, idx) => {
      const c = (conn && typeof conn === "object" ? conn : {}) as Record<string, unknown>;
      const anchorsRaw = Array.isArray(c.anchorPoints) ? c.anchorPoints : [];
      const fastenerDetail = normalizeFastenerDetail(c.fastenerDetail);
      return {
        id: String(c.id || `conn-${idx + 1}`),
        partAId: String(c.partAId || ""),
        partBId: String(c.partBId || ""),
        jointType: normalizeJointType(c.jointType),
        fastenerSpec: String(c.fastenerSpec || "32mm #8 Wood Screw"),
        quantity: Math.max(1, Math.round(Number(c.quantity) || 2)),
        anchorPoints: anchorsRaw.map((pt) => toVec3(pt, [0, 0, 0])),
        notes: String(c.notes ?? ""),
        ...(fastenerDetail ? { fastenerDetail } : {}),
      };
    });
  }

  if (Array.isArray(obj.assemblySteps)) {
    obj.assemblySteps = obj.assemblySteps.map((step, idx) => {
      const s = (step && typeof step === "object" ? step : {}) as Record<string, unknown>;
      return {
        stepNumber: Math.max(1, Math.round(Number(s.stepNumber) || idx + 1)),
        title: String(s.title || `Step ${idx + 1}`),
        instruction: String(s.instruction || "Assemble components according to diagram."),
        partIds: Array.isArray(s.partIds) ? s.partIds.map((id) => String(id)) : [],
      };
    });
  }

  return obj;
}

