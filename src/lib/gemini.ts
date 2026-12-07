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
import {
  estimateHydrogenCostUsd,
  type BuildErrorInfo,
  type BuildStreamMetrics,
  type GenerateStreamEvent,
  type TokenUsage,
} from "@/types/buildProgress";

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
  onEvent?: (event: GenerateStreamEvent) => void;
  abortSignal?: AbortSignal;
}

export interface GeminiGenerateResult {
  blueprint: FurnitureBlueprint;
  validation: ValidationResult;
  repaired: boolean;
  initialErrorCount: number;
  usage: TokenUsage;
}

function emptyUsage(): TokenUsage {
  return {
    promptTokens: 0,
    thoughtsTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    apiCalls: 0,
    estimatedCostUsd: 0,
  };
}

function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  const combined: TokenUsage = {
    promptTokens: a.promptTokens + b.promptTokens,
    thoughtsTokens: a.thoughtsTokens + b.thoughtsTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cachedTokens: a.cachedTokens + b.cachedTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    apiCalls: a.apiCalls + b.apiCalls,
  };
  combined.estimatedCostUsd = estimateHydrogenCostUsd(combined);
  return combined;
}

export function classifyGeminiError(err: unknown): BuildErrorInfo {
  const errObj =
    err && typeof err === "object" ? (err as Record<string, unknown>) : null;
  const errName = typeof errObj?.name === "string" ? errObj.name : "";
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj?.message === "string"
      ? errObj.message
      : String(err ?? "Unknown Gemini API error");
  const lower = rawMessage.toLowerCase();

  if (
    errName === "AbortError" ||
    lower.includes("aborted") ||
    lower.includes("build cancelled") ||
    lower.includes("the operation was aborted")
  ) {
    return {
      code: "cancelled",
      message: "Build cancelled by user.",
    };
  }

  const retryMatch =
    rawMessage.match(/retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*s/i) ||
    rawMessage.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  const retryAfterSec = retryMatch
    ? Math.max(1, Math.ceil(parseFloat(retryMatch[1])))
    : undefined;

  const status = typeof errObj?.status === "number" ? errObj.status : undefined;
  const isQuotaOr429 =
    status === 429 ||
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests");

  if (isQuotaOr429) {
    const isShortRateLimit =
      (lower.includes("perminute") ||
        lower.includes("per minute") ||
        lower.includes("rpm") ||
        lower.includes("rate limit")) &&
      !lower.includes("free_tier") &&
      !lower.includes("freetier") &&
      !lower.includes("perday") &&
      !lower.includes("per day") &&
      !lower.includes("daily") &&
      !lower.includes("limit: 0");

    if (isShortRateLimit) {
      return {
        code: "rate_limited",
        retryAfterSec,
        message: retryAfterSec
          ? `Gemini API rate limit reached. Please retry in ~${retryAfterSec}s or switch to the offline Local Parametric Engine.`
          : "Gemini API rate limit reached. Please wait a moment and retry, or switch to the offline Local Parametric Engine.",
        details: rawMessage,
      };
    }

    return {
      code: "quota_exhausted",
      retryAfterSec,
      message:
        "Free-tier Gemini token quota is exhausted (429 RESOURCE_EXHAUSTED). Switch to the Local Parametric Engine for instant offline builds, wait for your daily quota reset, or enter a different API key in Settings.",
      details: rawMessage,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied")
  ) {
    return {
      code: "invalid_api_key",
      message:
        "Gemini API key was rejected or lacks permission. Check your key in .env or Settings.",
      details: rawMessage,
    };
  }

  return {
    code: "api_error",
    message: rawMessage,
    details: rawMessage,
  };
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

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    count += 1;
    pos = idx + needle.length;
  }
  return count;
}

function scanStreamMetrics(jsonBuffer: string): BuildStreamMetrics {
  const idxMeta = jsonBuffer.indexOf('"metadata"');
  const idxMat = jsonBuffer.indexOf('"materials"');
  const idxParts = jsonBuffer.indexOf('"parts"');
  const idxConn = jsonBuffer.indexOf('"connections"');
  const idxSteps = jsonBuffer.indexOf('"assemblySteps"');

  let currentSection: string | undefined;
  const order: Array<[number, string]> = [
    [idxMeta, "metadata"],
    [idxMat, "materials"],
    [idxParts, "parts"],
    [idxConn, "connections"],
    [idxSteps, "assemblySteps"],
  ];
  let maxIdx = -1;
  for (const [idx, name] of order) {
    if (idx > maxIdx) {
      maxIdx = idx;
      currentSection = name;
    }
  }

  const matSlice =
    idxMat >= 0
      ? jsonBuffer.slice(idxMat, idxParts > idxMat ? idxParts : undefined)
      : "";
  const partsSlice =
    idxParts >= 0
      ? jsonBuffer.slice(idxParts, idxConn > idxParts ? idxConn : undefined)
      : "";
  const connSlice =
    idxConn >= 0
      ? jsonBuffer.slice(idxConn, idxSteps > idxConn ? idxSteps : undefined)
      : "";
  const stepsSlice = idxSteps >= 0 ? jsonBuffer.slice(idxSteps) : "";

  return {
    charsReceived: jsonBuffer.length,
    detectedMaterials: countOccurrences(matSlice, '"stockLengthMm"'),
    detectedParts: countOccurrences(partsSlice, '"materialId"'),
    detectedConnections: countOccurrences(connSlice, '"jointType"'),
    detectedSteps: countOccurrences(stepsSlice, '"stepNumber"'),
    currentSection,
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException("Build cancelled by user.", "AbortError");
  }
}

async function streamGeminiJson(params: {
  ai: GoogleGenAI;
  model: string;
  contents: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  >;
  thinkingLevel: ThinkingLevel;
  phase: "initial" | "repair";
  baseUsage: TokenUsage;
  onEvent?: (event: GenerateStreamEvent) => void;
  abortSignal?: AbortSignal;
}): Promise<{ text: string; callUsage: TokenUsage }> {
  const {
    ai,
    model,
    contents,
    thinkingLevel,
    phase,
    baseUsage,
    onEvent,
    abortSignal,
  } = params;

  throwIfAborted(abortSignal);

  const stream = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      systemInstruction: SYSTEM_INSTRUCTION,
      responseMimeType: "application/json",
      responseJsonSchema: FURNITURE_RESPONSE_JSON_SCHEMA,
      thinkingConfig: {
        thinkingLevel,
        includeThoughts: true,
      },
      abortSignal,
    },
  });

  let jsonBuffer = "";
  let thoughtStarted = false;
  let streamStarted = false;
  let lastScanAt = 0;
  const seenSections = new Set<string>();

  const callUsage: TokenUsage = {
    promptTokens: 0,
    thoughtsTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    apiCalls: 1,
  };

  for await (const chunk of stream) {
    throwIfAborted(abortSignal);

    const um = chunk.usageMetadata;
    if (um) {
      callUsage.promptTokens = um.promptTokenCount ?? callUsage.promptTokens;
      callUsage.thoughtsTokens =
        um.thoughtsTokenCount ?? callUsage.thoughtsTokens;
      callUsage.outputTokens =
        um.candidatesTokenCount ?? callUsage.outputTokens;
      callUsage.cachedTokens =
        um.cachedContentTokenCount ?? callUsage.cachedTokens;
      callUsage.totalTokens =
        um.totalTokenCount ??
        callUsage.promptTokens +
          callUsage.thoughtsTokens +
          callUsage.outputTokens;
      onEvent?.({
        type: "usage",
        usage: addUsage(baseUsage, callUsage),
      });
    }

    const parts = chunk.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts) && parts.length > 0) {
      for (const part of parts) {
        if (!part.text) continue;
        if (part.thought) {
          if (!thoughtStarted) {
            thoughtStarted = true;
            onEvent?.({
              type: "log",
              stage: phase === "repair" ? "ai_repair" : "ai_think",
              status: "running",
              title:
                phase === "repair"
                  ? "Reasoning through structural repair..."
                  : "Planning proportions, joints & board coordinates...",
              detail: `${model} thinking (${thinkingLevel.toLowerCase()})`,
            });
          }
          onEvent?.({ type: "thought", text: part.text });
        } else {
          if (!streamStarted) {
            streamStarted = true;
            onEvent?.({
              type: "log",
              stage: phase === "repair" ? "ai_repair" : "ai_stream",
              status: "running",
              title:
                phase === "repair"
                  ? "Streaming repaired Parametric Assembly JSON..."
                  : "Streaming Parametric Assembly JSON...",
            });
          }
          jsonBuffer += part.text;
        }
      }
    } else if (chunk.text) {
      if (!streamStarted) {
        streamStarted = true;
        onEvent?.({
          type: "log",
          stage: phase === "repair" ? "ai_repair" : "ai_stream",
          status: "running",
          title:
            phase === "repair"
              ? "Streaming repaired Parametric Assembly JSON..."
              : "Streaming Parametric Assembly JSON...",
        });
      }
      jsonBuffer += chunk.text;
    }

    const now = Date.now();
    if (jsonBuffer.length > 0 && now - lastScanAt >= 150) {
      lastScanAt = now;
      const metrics = scanStreamMetrics(jsonBuffer);
      onEvent?.({ type: "metrics", metrics });

      if (phase === "initial") {
        if (
          metrics.currentSection === "parts" &&
          !seenSections.has("parts")
        ) {
          seenSections.add("parts");
          onEvent?.({
            type: "log",
            stage: "ai_stream",
            status: "running",
            title: "Generating board dimensions & 3D coordinates...",
          });
        } else if (
          metrics.currentSection === "connections" &&
          !seenSections.has("connections")
        ) {
          seenSections.add("connections");
          onEvent?.({
            type: "log",
            stage: "ai_stream",
            status: "running",
            title: `Generating joinery & fasteners (${metrics.detectedParts} boards placed)...`,
          });
        } else if (
          metrics.currentSection === "assemblySteps" &&
          !seenSections.has("assemblySteps")
        ) {
          seenSections.add("assemblySteps");
          onEvent?.({
            type: "log",
            stage: "ai_stream",
            status: "running",
            title: `Writing workshop assembly sequence (${metrics.detectedConnections} joints)...`,
          });
        }
      }
    }
  }

  throwIfAborted(abortSignal);

  if (jsonBuffer.length > 0) {
    const finalMetrics = scanStreamMetrics(jsonBuffer);
    onEvent?.({ type: "metrics", metrics: finalMetrics });
  }

  callUsage.estimatedCostUsd = estimateHydrogenCostUsd(callUsage);
  return { text: jsonBuffer, callUsage };
}

export async function generateOrRefineWithGemini(
  params: GeminiGenerateParams
): Promise<GeminiGenerateResult> {
  const ai = new GoogleGenAI({ apiKey: params.apiKey });
  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const { onEvent, abortSignal } = params;

  const anchorText = buildScaleAnchorText(params.scaleAnchor);
  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);

  onEvent?.({
    type: "log",
    stage: "prepare",
    status: "done",
    title:
      params.mode === "refine"
        ? `Prepared refinement context (${model})`
        : `Prepared parametric generation request (${model})`,
    detail: [
      hasImage ? "Multimodal reference image attached" : "Text prompt",
      anchorText ? "Scale anchors locked" : "Ergonomic auto-scaling",
    ].join(" · "),
  });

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

  let totalUsage = emptyUsage();
  const initialRes = await streamGeminiJson({
    ai,
    model,
    contents,
    thinkingLevel: ThinkingLevel.MEDIUM,
    phase: "initial",
    baseUsage: totalUsage,
    onEvent,
    abortSignal,
  });
  totalUsage = addUsage(totalUsage, initialRes.callUsage);

  if (!initialRes.text.trim()) {
    throw new Error("Gemini returned an empty response.");
  }

  onEvent?.({
    type: "log",
    stage: "schema_parse",
    status: "running",
    title: "Validating Parametric Assembly JSON schema...",
  });

  let blueprint = parseBlueprintFromText(initialRes.text);

  onEvent?.({
    type: "log",
    stage: "schema_parse",
    status: "done",
    title: `Parsed ${blueprint.parts.length} parts, ${blueprint.materials.length} stock materials & ${blueprint.connections.length} joints`,
  });

  onEvent?.({
    type: "log",
    stage: "validate",
    status: "running",
    title: "Running deterministic AABB collision, grounding & span checks...",
  });

  let validation = validateBlueprint(blueprint);
  const initialErrorCount = validation.summary.errors;
  let repaired = false;

  // 1-Shot Deterministic Self-Healing Loop when critical geometry errors exist
  if (validation.summary.errors > 0) {
    const issueSummary = validation.issues
      .filter((i) => i.severity === "error")
      .slice(0, 3)
      .map((i) => i.title)
      .join("; ");

    onEvent?.({
      type: "log",
      stage: "validate",
      status: "warning",
      title: `Detected ${validation.summary.errors} structural error(s) — launching auto-repair pass`,
      detail: issueSummary,
    });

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
      const repairRes = await streamGeminiJson({
        ai,
        model,
        contents: [{ text: repairPrompt }],
        thinkingLevel: ThinkingLevel.HIGH,
        phase: "repair",
        baseUsage: totalUsage,
        onEvent,
        abortSignal,
      });
      totalUsage = addUsage(totalUsage, repairRes.callUsage);

      if (repairRes.text.trim()) {
        const candidate = parseBlueprintFromText(repairRes.text);
        const candidateValidation = validateBlueprint(candidate);
        if (
          candidateValidation.summary.errors <= validation.summary.errors
        ) {
          blueprint = candidate;
          validation = candidateValidation;
          repaired = true;
          onEvent?.({
            type: "log",
            stage: "ai_repair",
            status:
              candidateValidation.summary.errors === 0 ? "done" : "warning",
            title:
              candidateValidation.summary.errors === 0
                ? `Auto-repair resolved all ${initialErrorCount} geometry issue(s)`
                : `Auto-repair reduced errors (${initialErrorCount} → ${candidateValidation.summary.errors})`,
          });
        }
      }
    } catch (repairErr) {
      if (classifyGeminiError(repairErr).code === "cancelled") {
        throw repairErr;
      }
      onEvent?.({
        type: "log",
        stage: "ai_repair",
        status: "warning",
        title: "Auto-repair pass did not improve geometry; keeping initial blueprint",
      });
    }
  } else {
    onEvent?.({
      type: "log",
      stage: "validate",
      status: "done",
      title: `Structural checks passed (${validation.summary.groundedPartCount}/${validation.summary.totalPartCount} grounded, ${validation.summary.warnings} warnings)`,
    });
  }

  onEvent?.({
    type: "usage",
    usage: totalUsage,
  });

  onEvent?.({
    type: "log",
    stage: "finalize",
    status: "done",
    title: `Ready: ${blueprint.metadata.name} (${blueprint.metadata.overallWidthMm}×${blueprint.metadata.overallDepthMm}×${blueprint.metadata.overallHeightMm} mm)`,
    detail:
      totalUsage.totalTokens > 0
        ? `Used ${totalUsage.totalTokens.toLocaleString("en-US")} tokens across ${totalUsage.apiCalls} call(s)`
        : undefined,
  });

  return {
    blueprint,
    validation,
    repaired,
    initialErrorCount,
    usage: totalUsage,
  };
}
