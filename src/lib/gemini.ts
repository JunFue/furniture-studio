import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import {
  FurnitureBlueprintSchema,
  normalizeRawBlueprint,
  type FurnitureBlueprint,
  type ScaleAnchor,
  type ValidationResult,
} from "@/types/furniture";
import {
  formatValidationReportForAI,
  validateBlueprint,
} from "@/lib/validator";

export const DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen";

export const FURNITURE_RESPONSE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["metadata", "materials", "parts", "connections", "assemblySteps"],
  properties: {
    metadata: {
      type: "object",
      additionalProperties: false,
      required: [
        "name",
        "description",
        "overallWidthMm",
        "overallDepthMm",
        "overallHeightMm",
        "units",
        "difficulty",
      ],
      properties: {
        name: { type: "string" },
        description: { type: "string" },
        overallWidthMm: { type: "number" },
        overallDepthMm: { type: "number" },
        overallHeightMm: { type: "number" },
        units: { type: "string", enum: ["mm", "in"] },
        difficulty: {
          type: "string",
          enum: ["beginner", "intermediate", "advanced"],
        },
        inferredScaleNote: { type: "string" },
      },
    },
    materials: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "name",
          "type",
          "thicknessMm",
          "stockWidthMm",
          "stockLengthMm",
          "colorHex",
          "woodGrain",
        ],
        properties: {
          id: { type: "string" },
          name: { type: "string" },
          type: { type: "string", enum: ["sheet", "lumber", "metal_tube"] },
          thicknessMm: { type: "number" },
          stockWidthMm: { type: "number" },
          stockLengthMm: { type: "number" },
          colorHex: { type: "string" },
          woodGrain: { type: "boolean" },
          pricePerStockUnit: { type: "number" },
        },
      },
    },
    parts: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "label",
          "role",
          "materialId",
          "lengthMm",
          "widthMm",
          "thicknessMm",
          "position",
          "rotation",
          "grainDirection",
          "edgeBanding",
          "assemblyStep",
        ],
        properties: {
          id: { type: "string" },
          label: { type: "string" },
          role: { type: "string" },
          materialId: { type: "string" },
          lengthMm: { type: "number" },
          widthMm: { type: "number" },
          thicknessMm: { type: "number" },
          position: { type: "array", items: { type: "number" } },
          rotation: { type: "array", items: { type: "number" } },
          grainDirection: {
            type: "string",
            enum: ["length", "width", "none"],
          },
          edgeBanding: {
            type: "object",
            additionalProperties: false,
            required: ["top", "bottom", "left", "right"],
            properties: {
              top: { type: "boolean" },
              bottom: { type: "boolean" },
              left: { type: "boolean" },
              right: { type: "boolean" },
            },
          },
          assemblyStep: { type: "integer" },
        },
      },
    },
    connections: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "partAId",
          "partBId",
          "jointType",
          "fastenerSpec",
          "quantity",
          "anchorPoints",
          "notes",
        ],
        properties: {
          id: { type: "string" },
          partAId: { type: "string" },
          partBId: { type: "string" },
          jointType: {
            type: "string",
            enum: [
              "pocket_screw",
              "wood_dowel",
              "butt_screw",
              "l_bracket",
              "dado",
              "cam_lock",
            ],
          },
          fastenerSpec: { type: "string" },
          quantity: { type: "integer" },
          anchorPoints: {
            type: "array",
            items: { type: "array", items: { type: "number" } },
          },
          notes: { type: "string" },
        },
      },
    },
    assemblySteps: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["stepNumber", "title", "instruction", "partIds"],
        properties: {
          stepNumber: { type: "integer" },
          title: { type: "string" },
          instruction: { type: "string" },
          partIds: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
} as const;

const SYSTEM_INSTRUCTION = `You are a master furniture engineer, cabinetmaker, and CAD systems architect.
Your job is to output a buildable, structurally sound Parametric Assembly JSON Blueprint composed of real-world stock materials (sheet goods, dimensional lumber, steel square tubing).

STRICT COORDINATE & GEOMETRY CONVENTION (MILLIMETERS):
1. All dimensions and coordinates are in millimeters (mm). Floor plane is y = 0.
2. Furniture is centered around x = 0 (left/right width) and z = 0 (back/front depth), resting flush on y = 0.
3. Each part's "position": [x, y, z] is the EXACT GEOMETRIC CENTER of that board.
4. Before rotation, a board's local box axes are:
   - Local X = lengthMm
   - Local Y = thicknessMm
   - Local Z = widthMm
5. "rotation": [rx, ry, rz] is in RADIANS (Euler XYZ):
   - Horizontal panel (shelf, top, bottom deck): [0, 0, 0] -> world size (lengthMm, thicknessMm, widthMm)
   - Vertical left/right side panel or divider: [0, 0, 1.5707963] -> world size (thicknessMm, lengthMm, widthMm)
   - Vertical front/back panel or front/rear plinth: [1.5707963, 0, 0] -> world size (lengthMm, widthMm, thicknessMm)
   - Horizontal side rail/stretcher running along Z: [0, 1.5707963, 0] -> world size (widthMm, thicknessMm, lengthMm)
   - Vertical leg: [0, 0, 1.5707963] -> world size (thicknessMm, lengthMm, widthMm)

EXACT FLUSH ARITHMETIC (NO OVERLAPS > 1mm, NO FLOATING PARTS):
- Example: A cabinet W=1000mm, D=400mm, H=800mm made of 18mm sheet:
  - Left side (H=800, D=400, T=18): rot=[0,0,1.5707963], pos=[-(1000/2 - 18/2), 800/2, 0] = [-491, 400, 0]. Occupies X=[-500..-482], Y=[0..800].
  - Right side: pos=[491, 400, 0]. Occupies X=[482..500], Y=[0..800].
  - Top panel fitting BETWEEN sides: lengthMm = 1000 - 36 = 964mm, widthMm = 400, thicknessMm = 18, rot=[0,0,0], pos=[0, 800 - 9, 0] = [0, 791, 0]. Occupies X=[-482..482], Y=[782..800]. Zero overlap!
  - Or Top panel resting ON TOP of shorter sides (H_side = 800 - 18 = 782): side posY = 391, top lengthMm = 1000, pos=[0, 791, 0].
  - Back panel (6mm): fits behind shelves inside sides (X=[-482..482] -> lengthMm=964, Z=[-200..-194] -> posZ=-197, rot=[1.5707963,0,0]), and interior shelves reduce widthMm by 6mm (394mm, posZ=+3) so they meet the 6mm back panel flush without colliding!
- Every single part MUST touch y=0 OR be in flush contact (gap <= 2mm) with a grounded vertical support!
- Avoid unsupported horizontal spans > 900mm for 18mm plywood or > 600mm for 12mm plywood: add center vertical dividers or longitudinal aprons/stretchers underneath!

MATERIALS & REAL-WORLD STOCK:
- Sheet goods: standard stockLengthMm=2440, stockWidthMm=1220.
- Lumber/metal_tube: stockLengthMm=2400 or 3000, stockWidthMm=thicknessMm.
- Provide realistic 6-digit hex colorHex (e.g. #DEC29B birch, #7C5338 walnut, #C99E67 oak, #C48F65 marine ply, #27272A matte black steel).

VISION & SCALE ANCHORS:
- If an image is provided, faithfully match its architectural form, bay layout, leg style, and shelf/cabinet arrangement.
- If the user provides target scale anchor dimensions (Width, Depth, or Height), obey those exact dimensions.
- If the user leaves dimensions unspecified when uploading an image, infer realistic ergonomic woodworking dimensions (e.g., desk height 750mm, counter/credenza height 900mm, TV console height 500–550mm, shelf depth 300–350mm, bedside height 550mm) and clearly explain your proportional assumptions in metadata.inferredScaleNote.`;

export interface GeminiGenerateParams {
  prompt: string;
  mode: "generate" | "refine";
  currentBlueprint?: FurnitureBlueprint;
  imageBase64?: string;
  imageMimeType?: string;
  scaleAnchor?: ScaleAnchor;
  apiKey: string;
}

export interface GeminiGenerateResult {
  blueprint: FurnitureBlueprint;
  validation: ValidationResult;
  repaired: boolean;
  initialErrorCount: number;
}

function buildScaleAnchorText(scaleAnchor?: ScaleAnchor): string {
  if (!scaleAnchor) return "";
  const parts: string[] = [];
  if (scaleAnchor.widthMm) parts.push(`Target Overall Width = ${scaleAnchor.widthMm}mm`);
  if (scaleAnchor.depthMm) parts.push(`Target Overall Depth = ${scaleAnchor.depthMm}mm`);
  if (scaleAnchor.heightMm) parts.push(`Target Overall Height = ${scaleAnchor.heightMm}mm`);
  if (parts.length === 0) return "";
  return `\nSCALE ANCHOR CONSTRAINTS (MANDATORY): ${parts.join(", ")}.`;
}

function parseBlueprintFromText(rawText: string): FurnitureBlueprint {
  const cleaned = rawText
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned);
  const normalized = normalizeRawBlueprint(parsed);
  return FurnitureBlueprintSchema.parse(normalized);
}

export async function generateOrRefineWithGemini(
  params: GeminiGenerateParams
): Promise<GeminiGenerateResult> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;

  const anchorText = buildScaleAnchorText(params.scaleAnchor);
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);

  let userPrompt = "";
  if (params.mode === "refine" && params.currentBlueprint) {
    userPrompt = `REFINE EXISTING FURNITURE BLUEPRINT.
Current Blueprint JSON:
${JSON.stringify(params.currentBlueprint)}

User Refinement Request: "${params.prompt || "Improve structural strength and proportions"}"${anchorText}
${hasImage ? "\nUse the attached reference image for visual alignment alongside the refinement instructions." : ""}
Preserve existing material IDs/styles unless asked to change them. Recalculate ALL affected part lengths, positions, anchorPoints, and overallWidthMm/DepthMm/HeightMm so every joint fits flush with ZERO overlaps > 1mm and ZERO floating parts.`;
  } else {
    userPrompt = `GENERATE NEW PARAMETRIC FURNITURE BLUEPRINT.
User Request: "${params.prompt || "Design a functional modern wooden piece matching the attached reference image"}"${anchorText}
${
  hasImage && !anchorText
    ? "\nAn image is attached with NO explicit scale anchors: infer standard ergonomic proportions and explain them in metadata.inferredScaleNote."
    : ""
}
Output the complete Parametric Assembly JSON strictly matching the schema.`;
  }

  const contents: Array<
    | { text: string }
    | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (params.imageBase64 && params.imageMimeType) {
    contents.push({
      inlineData: {
        data: params.imageBase64,
        mimeType: params.imageMimeType,
      },
    });
  }
  contents.push({ text: userPrompt });

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema: FURNITURE_RESPONSE_JSON_SCHEMA,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.MEDIUM,
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }

  let blueprint = parseBlueprintFromText(text);
  let validation = validateBlueprint(blueprint);
  const initialErrorCount = validation.summary.errors;
  let repaired = false;

  // 1-Shot Deterministic Self-Healing Loop when critical geometry errors exist
  if (validation.summary.errors > 0) {
    const report = formatValidationReportForAI(validation, blueprint);
    const repairPrompt = `STRUCTURAL VALIDATION FAILED. Fix all geometry errors below while keeping the intended furniture design intact.

Validation Report:
${report}

Flawed Blueprint JSON:
${JSON.stringify(blueprint)}

Instructions:
- Eliminate all AABB collisions (> 1mm overlap) by adjusting part lengths or positions so panels butt cleanly (or declare dado joints <= 8mm).
- Ensure every part rests on y = 0 or touches a floor-supported part within <= 2mm.
- Fix any unsupported horizontal spans by adding dividers/aprons or tightening shelf spans.
Return the corrected complete Blueprint JSON.`;

    try {
      const repairResponse = await ai.models.generateContent({
        model,
        contents: [{ text: repairPrompt }],
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseJsonSchema: FURNITURE_RESPONSE_JSON_SCHEMA,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.HIGH,
          },
        },
      });

      if (repairResponse.text) {
        const candidate = parseBlueprintFromText(repairResponse.text);
        const candidateValidation = validateBlueprint(candidate);
        if (
          candidateValidation.summary.errors <= validation.summary.errors
        ) {
          blueprint = candidate;
          validation = candidateValidation;
          repaired = true;
        }
      }
    } catch {
      // Keep original blueprint + validation errors if repair response fails to parse
    }
  }

  return {
    blueprint,
    validation,
    repaired,
    initialErrorCount,
  };
}
