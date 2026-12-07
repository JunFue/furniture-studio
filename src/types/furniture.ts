import { z } from "zod";

export const UnitSchema = z.enum(["mm", "in"]);
export type Unit = z.infer<typeof UnitSchema>;

export const DifficultySchema = z.enum(["beginner", "intermediate", "advanced"]);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const MaterialTypeSchema = z.enum(["sheet", "lumber", "metal_tube"]);
export type MaterialType = z.infer<typeof MaterialTypeSchema>;

export const GrainDirectionSchema = z.enum(["length", "width", "none"]);
export type GrainDirection = z.infer<typeof GrainDirectionSchema>;

export const JointTypeSchema = z.enum([
  "pocket_screw",
  "wood_dowel",
  "butt_screw",
  "l_bracket",
  "dado",
  "cam_lock",
]);
export type JointType = z.infer<typeof JointTypeSchema>;

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3Schema>;

export const MetadataSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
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

export interface SavedProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  blueprint: FurnitureBlueprint;
  referenceImageDataUrl?: string;
  scaleAnchor?: ScaleAnchor;
  history: PromptHistoryItem[];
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
  | "storage_cabinet";

export function mmToIn(mm: number): number {
  return mm / 25.4;
}

export function inToMm(inches: number): number {
  return inches * 25.4;
}

export function formatDim(mm: number, unit: Unit, decimals?: number): string {
  if (unit === "in") {
    const val = mmToIn(mm);
    return `${val.toFixed(decimals ?? 2)} in`;
  }
  const d = decimals ?? (Math.abs(mm - Math.round(mm)) < 0.05 ? 0 : 1);
  return `${mm.toFixed(d)} mm`;
}

export function formatDimNumber(mm: number, unit: Unit): string {
  if (unit === "in") {
    return `${mmToIn(mm).toFixed(2)}"`;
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
    const units = String(m.units ?? "mm").toLowerCase();
    m.units = units === "in" ? "in" : "mm";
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
      const t = String(item.type ?? "sheet").toLowerCase();
      const matType =
        t === "lumber" || t === "metal_tube" || t === "sheet" ? t : "sheet";
      return {
        id: String(item.id || `mat-${idx + 1}`),
        name: String(item.name || `Material ${idx + 1}`),
        type: matType,
        thicknessMm: Math.max(1, Number(item.thicknessMm) || 18),
        stockWidthMm: Math.max(10, Number(item.stockWidthMm) || (matType === "sheet" ? 1220 : 40)),
        stockLengthMm: Math.max(100, Number(item.stockLengthMm) || 2440),
        colorHex: normalizeHex(item.colorHex),
        woodGrain: typeof item.woodGrain === "boolean" ? item.woodGrain : matType !== "metal_tube",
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
      return {
        id: String(p.id || `part-${idx + 1}`),
        label: String(p.label || `Part ${idx + 1}`),
        role: String(p.role || "panel"),
        materialId: String(p.materialId || "mat-1"),
        lengthMm: Math.max(1, Number(p.lengthMm) || 100),
        widthMm: Math.max(1, Number(p.widthMm) || 100),
        thicknessMm: Math.max(1, Number(p.thicknessMm) || 18),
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
    const validJoints = new Set([
      "pocket_screw",
      "wood_dowel",
      "butt_screw",
      "l_bracket",
      "dado",
      "cam_lock",
    ]);
    obj.connections = obj.connections.map((conn, idx) => {
      const c = (conn && typeof conn === "object" ? conn : {}) as Record<string, unknown>;
      const jt = String(c.jointType ?? "pocket_screw").toLowerCase();
      const anchorsRaw = Array.isArray(c.anchorPoints) ? c.anchorPoints : [];
      return {
        id: String(c.id || `conn-${idx + 1}`),
        partAId: String(c.partAId || ""),
        partBId: String(c.partBId || ""),
        jointType: validJoints.has(jt) ? jt : "pocket_screw",
        fastenerSpec: String(c.fastenerSpec || "32mm #8 Wood Screw"),
        quantity: Math.max(1, Math.round(Number(c.quantity) || 2)),
        anchorPoints: anchorsRaw.map((pt) => toVec3(pt, [0, 0, 0])),
        notes: String(c.notes ?? ""),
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
