import { z } from "zod";
import type { TokenUsage } from "@/types/buildProgress";
import {
  UnitSchema,
  type FurnitureBlueprint,
  type JointType,
  type Unit,
} from "@/types/furniture";

export const StockStandardSchema = z.enum(["metric", "imperial"]);
export type StockStandard = z.infer<typeof StockStandardSchema>;

export const WorkshopToolIdSchema = z.enum([
  "circular_saw",
  "track_saw",
  "table_saw",
  "pocket_hole_jig",
  "dowel_jig",
  "router_dado",
  "cam_lock_jig",
  "welder",
]);
export type WorkshopToolId = z.infer<typeof WorkshopToolIdSchema>;

export interface WorkshopToolDefinition {
  id: WorkshopToolId;
  label: string;
  category: "Cutting" | "Joinery" | "Metalwork";
  description: string;
  enabledJoints: JointType[];
}

export const WORKSHOP_TOOLS: WorkshopToolDefinition[] = [
  {
    id: "circular_saw",
    label: "Circular Saw / Drill",
    category: "Cutting",
    description: "Straight sheet cuts, butt screws, and L-brackets.",
    enabledJoints: ["butt_screw", "l_bracket"],
  },
  {
    id: "track_saw",
    label: "Track / Plunge Saw",
    category: "Cutting",
    description: "Precision splinter-free plywood breakdown cuts.",
    enabledJoints: ["butt_screw", "l_bracket"],
  },
  {
    id: "table_saw",
    label: "Table Saw",
    category: "Cutting",
    description: "Repeatable rip cuts and clean square carcass panels.",
    enabledJoints: ["butt_screw", "l_bracket"],
  },
  {
    id: "pocket_hole_jig",
    label: "Pocket-Hole Jig",
    category: "Joinery",
    description: "Concealed angled pocket screws for rapid assembly.",
    enabledJoints: ["pocket_screw"],
  },
  {
    id: "dowel_jig",
    label: "Dowel / Domino Jig",
    category: "Joinery",
    description: "Strong invisible wood dowel alignment joints.",
    enabledJoints: ["wood_dowel"],
  },
  {
    id: "router_dado",
    label: "Router / Dado Stack",
    category: "Joinery",
    description: "Recessed dado grooves for ultra-rigid shelf seating.",
    enabledJoints: ["dado"],
  },
  {
    id: "cam_lock_jig",
    label: "Cam-Lock / Knock-Down",
    category: "Joinery",
    description: "Flat-pack cam lock & bolt fasteners for disassembly.",
    enabledJoints: ["cam_lock"],
  },
  {
    id: "welder",
    label: "Steel Tube Welder / Tap",
    category: "Metalwork",
    description: "Square steel tube frames, gussets, and metal legs.",
    enabledJoints: ["l_bracket"],
  },
];

export const UserProfileSchema = z.object({
  id: z.string().optional(),
  email: z.string().optional(),
  displayName: z.string().default(""),
  preferredUnits: UnitSchema.default("mm"),
  stockStandard: StockStandardSchema.default("metric"),
  defaultKerfMm: z.number().min(0).max(12).default(3.2),
  ownedTools: z
    .array(WorkshopToolIdSchema)
    .default(["circular_saw", "pocket_hole_jig", "dowel_jig"]),
  onboardingCompleted: z.boolean().default(false),
  dailyAiLimit: z.number().int().min(1).default(15),
});

export type UserProfile = z.infer<typeof UserProfileSchema>;

export const DEFAULT_USER_PROFILE: UserProfile = {
  displayName: "",
  preferredUnits: "mm",
  stockStandard: "metric",
  defaultKerfMm: 3.2,
  ownedTools: ["circular_saw", "pocket_hole_jig", "dowel_jig"],
  onboardingCompleted: false,
  dailyAiLimit: 15,
};

export interface ProjectVersion {
  id: string;
  projectId: string;
  versionNumber: number;
  label: string;
  prompt?: string;
  engine?: string;
  blueprint: FurnitureBlueprint;
  validationErrors: number;
  validationWarnings: number;
  tokenUsage?: TokenUsage;
  createdAt: string;
}

export interface QuotaStatus {
  authenticated: boolean;
  supabaseConfigured: boolean;
  usedToday: number;
  limitToday: number;
  remainingToday: number;
  tokensUsedToday: number;
  byokActive: boolean;
  isGuestLimitReached: boolean;
  isUserLimitReached: boolean;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  displayName: string;
}

/**
 * Formats workshop tool ownership and regional stock rules into an explicit
 * instruction block for Gemini 4 Hydrogen so generated joinery matches the user's shop.
 */
export function buildWorkshopToolsPrompt(params: {
  ownedTools?: WorkshopToolId[];
  stockStandard?: StockStandard;
  preferredUnits?: Unit;
}): string {
  const lines: string[] = [];

  if (params.stockStandard === "imperial") {
    lines.push(
      'STOCK STANDARD: Use Imperial North American sheet dimensions (stockLengthMm=2438, stockWidthMm=1219 for 4×8 ft plywood; standard 3/4" ply=18mm, 1/2" ply=12mm, 1/4" back=6mm) and set metadata.units="in".'
    );
  } else if (params.stockStandard === "metric") {
    lines.push(
      'STOCK STANDARD: Use Metric sheet dimensions (stockLengthMm=2440, stockWidthMm=1220; standard 18mm/12mm/6mm plywood) and set metadata.units="mm".'
    );
  }

  if (params.preferredUnits) {
    lines.push(`PREFERRED DISPLAY UNITS: Set metadata.units="${params.preferredUnits}".`);
  }

  if (params.ownedTools && params.ownedTools.length > 0) {
    const allowedJoints = new Set<JointType>(["butt_screw", "l_bracket"]);
    const toolLabels: string[] = [];
    for (const id of params.ownedTools) {
      const def = WORKSHOP_TOOLS.find((t) => t.id === id);
      if (def) {
        toolLabels.push(def.label);
        for (const jt of def.enabledJoints) allowedJoints.add(jt);
      }
    }
    const allowMetal = params.ownedTools.includes("welder");
    lines.push(
      `USER WORKSHOP TOOLS OWNED: ${toolLabels.join(", ")}.`
    );
    lines.push(
      `JOINERY CONSTRAINT: Prefer ONLY these connection jointTypes that match the user's tools: ${Array.from(
        allowedJoints
      ).join(", ")}.${
        !allowMetal
          ? " Avoid custom welded steel tubing unless explicitly requested by the user."
          : ""
      }`
    );
  }

  return lines.length > 0 ? `\nWORKSHOP PROFILE CONSTRAINTS:\n${lines.join("\n")}` : "";
}
