import assert from "node:assert/strict";
import { ThinkingLevel } from "@google/genai";
import { NextRequest } from "next/server";
import { GET, POST } from "../src/app/api/generate/route";
import { GET as profileGET } from "../src/app/api/profile/route";
import { GET as projectsGET } from "../src/app/api/projects/route";
import { computeBOM } from "../src/lib/bom";
import { optimizeCutList } from "../src/lib/cutListOptimizer";
import {
  buildGeminiModelFallbackChain,
  classifyGeminiError,
  computeBackoffDelayMs,
  executeWithModelFallback,
  generateOrRefineWithGemini,
  getThinkingLevelForRequest,
  isRetryableTransientError,
  retryWithBackoff,
  type GeminiClientLike,
} from "../src/lib/gemini";
import { generateOrRefineLocalParametric } from "../src/lib/parametricFallback";
import { PRESET_LIST } from "../src/lib/presets";
import {
  parseGuestQuotaCookie,
  serializeGuestQuotaCookie,
} from "../src/lib/supabase/quota";
import { validateBlueprint } from "../src/lib/validator";
import { buildWorkshopToolsPrompt } from "../src/types/account";
import {
  SERVICE_UNAVAILABLE_USER_MESSAGE,
  type GenerateStreamEvent,
} from "../src/types/buildProgress";
import { FurnitureBlueprintSchema, type FurnitureBlueprint } from "../src/types/furniture";

console.log("=== JoineryLab Core Engine Verification ===\n");

// 1. Validate all 5 presets pass strict Zod schema and structural validator with 0 errors & 0 warnings
for (const entry of PRESET_LIST) {
  const parsed = FurnitureBlueprintSchema.parse(entry.blueprint);
  const val = validateBlueprint(parsed);
  console.log(
    `[PRESET] ${entry.shortLabel} (${parsed.metadata.name}): ${parsed.parts.length} parts, errors=${val.summary.errors}, warnings=${val.summary.warnings}, infos=${val.summary.infos}`
  );
  if (val.summary.errors > 0 || val.summary.warnings > 0) {
    console.error("Validation issues:", JSON.stringify(val.issues, null, 2));
  }
  assert.equal(val.summary.errors, 0, `${entry.key} must have 0 structural errors`);
  assert.equal(val.summary.warnings, 0, `${entry.key} must have 0 span warnings`);

  const cut = optimizeCutList(parsed, { kerfMm: 3.2, trimMm: 5, respectGrain: true });
  assert.equal(cut.oversizedParts.length, 0, `${entry.key} must have 0 oversized parts`);
  const bom = computeBOM(parsed, cut);
  assert.ok(bom.stockItems.length > 0, `${entry.key} must generate BOM stock items`);
  console.log(
    `         Cut-List: ${cut.totalSheets} sheets (${cut.overallSheetEfficiencyPct.toFixed(
      1
    )}% yield), ${cut.totalLinearBars} bars (${cut.overallLinearEfficiencyPct.toFixed(
      1
    )}% yield), Est $${bom.estimatedTotalCost.toFixed(2)}`
  );
}

// 2. Synthetic validator tests
const baseShelf: FurnitureBlueprint = structuredClone(PRESET_LIST[0].blueprint);

// 2a. Floating part detection
const floatTest = structuredClone(baseShelf);
floatTest.parts.push({
  id: "floating-test",
  label: "Floating Shelf",
  role: "shelf",
  materialId: "mat-birch-18",
  lengthMm: 300,
  widthMm: 200,
  thicknessMm: 18,
  position: [0, 900, 500],
  rotation: [0, 0, 0],
  grainDirection: "length",
  edgeBanding: { top: false, bottom: false, left: false, right: false },
  assemblyStep: 3,
});
const floatRes = validateBlueprint(floatTest);
assert.ok(
  floatRes.issues.some((i) => i.type === "floating_part" && i.partIds.includes("floating-test")),
  "Validator must detect floating part"
);
console.log("\n[PASS] Floating part detector triggered cleanly.");

// 2b. AABB collision detection (10mm overlap)
const collTest = structuredClone(baseShelf);
collTest.parts[6].position = [0, 413, 3];
collTest.parts[7].position = [0, 421, 3]; // 18mm thick boards 8mm apart => 10mm overlap
const collRes = validateBlueprint(collTest);
assert.ok(
  collRes.issues.some((i) => i.type === "collision"),
  "Validator must detect 10mm AABB collision"
);
console.log("[PASS] AABB collision detector triggered cleanly.");

// 2c. Unsupported horizontal span check (1100mm on 18mm ply, 700mm on 12mm ply)
const spanTest: FurnitureBlueprint = {
  metadata: {
    name: "Span Test Table",
    description: "Long span bench",
    overallWidthMm: 1200,
    overallDepthMm: 400,
    overallHeightMm: 450,
    units: "mm",
    difficulty: "beginner",
  },
  materials: [
    {
      id: "mat-18",
      name: "18mm Plywood",
      type: "sheet",
      thicknessMm: 18,
      stockWidthMm: 1220,
      stockLengthMm: 2440,
      colorHex: "#DEC29B",
      woodGrain: true,
    },
    {
      id: "mat-12",
      name: "12mm Plywood",
      type: "sheet",
      thicknessMm: 12,
      stockWidthMm: 1220,
      stockLengthMm: 2440,
      colorHex: "#DEC29B",
      woodGrain: true,
    },
  ],
  parts: [
    {
      id: "side-l",
      label: "Left Side",
      role: "left_side",
      materialId: "mat-18",
      lengthMm: 432,
      widthMm: 400,
      thicknessMm: 18,
      position: [-591, 216, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    {
      id: "side-r",
      label: "Right Side",
      role: "right_side",
      materialId: "mat-18",
      lengthMm: 432,
      widthMm: 400,
      thicknessMm: 18,
      position: [591, 216, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    {
      id: "top-18",
      label: "Long 18mm Top",
      role: "top_panel",
      materialId: "mat-18",
      lengthMm: 1200,
      widthMm: 400,
      thicknessMm: 18,
      position: [0, 441, 0],
      rotation: [0, 0, 0],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "shelf-12",
      label: "12mm Mid Shelf",
      role: "shelf",
      materialId: "mat-12",
      lengthMm: 1164,
      widthMm: 400,
      thicknessMm: 12,
      position: [0, 220, 0],
      rotation: [0, 0, 0],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
  ],
  connections: [],
  assemblySteps: [{ stepNumber: 1, title: "Build", instruction: "Assemble", partIds: ["side-l", "side-r", "top-18", "shelf-12"] }],
};
const spanRes = validateBlueprint(spanTest);
assert.ok(
  spanRes.issues.some((i) => i.type === "unsupported_span" && i.partIds.includes("top-18")),
  "Validator must warn/error on 1164mm unsupported 18mm span"
);
assert.ok(
  spanRes.issues.some((i) => i.type === "unsupported_span" && i.severity === "error" && i.partIds.includes("shelf-12")),
  "Validator must error on 1164mm unsupported 12mm span"
);
console.log("[PASS] Unsupported horizontal span check triggered cleanly for 18mm and 12mm boards.");

// 2d. Dado joint exemption (5mm engagement declared in connections)
const dadoTest: FurnitureBlueprint = {
  metadata: {
    name: "Dado Test",
    description: "Dado joint",
    overallWidthMm: 600,
    overallDepthMm: 300,
    overallHeightMm: 600,
    units: "mm",
    difficulty: "beginner",
  },
  materials: [
    {
      id: "mat-18",
      name: "18mm Birch",
      type: "sheet",
      thicknessMm: 18,
      stockWidthMm: 1220,
      stockLengthMm: 2440,
      colorHex: "#DEC29B",
      woodGrain: true,
    },
  ],
  parts: [
    {
      id: "left",
      label: "Left Side",
      role: "left_side",
      materialId: "mat-18",
      lengthMm: 600,
      widthMm: 300,
      thicknessMm: 18,
      position: [-291, 300, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    {
      id: "right",
      label: "Right Side",
      role: "right_side",
      materialId: "mat-18",
      lengthMm: 600,
      widthMm: 300,
      thicknessMm: 18,
      position: [291, 300, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    {
      id: "shelf-dado",
      label: "Dado Shelf",
      role: "shelf",
      materialId: "mat-18",
      lengthMm: 574, // penetrates 5mm into each side (-287..+287 vs inner -282..+282)
      widthMm: 300,
      thicknessMm: 18,
      position: [0, 300, 0],
      rotation: [0, 0, 0],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
  ],
  connections: [
    {
      id: "c1",
      partAId: "shelf-dado",
      partBId: "left",
      jointType: "dado",
      fastenerSpec: "5mm Stopped Dado + Glue",
      quantity: 1,
      anchorPoints: [[-282, 300, 0]],
      notes: "Dado left",
    },
    {
      id: "c2",
      partAId: "shelf-dado",
      partBId: "right",
      jointType: "dado",
      fastenerSpec: "5mm Stopped Dado + Glue",
      quantity: 1,
      anchorPoints: [[282, 300, 0]],
      notes: "Dado right",
    },
  ],
  assemblySteps: [{ stepNumber: 1, title: "Assemble", instruction: "Fit dado", partIds: ["left", "right", "shelf-dado"] }],
};
const dadoRes = validateBlueprint(dadoTest);
assert.equal(dadoRes.summary.errors, 0, "Declared 5mm dado joints must NOT fail collision check");
assert.equal(dadoRes.summary.infos, 2, "Dado joints should emit 2 info items");
console.log("[PASS] Dado joint exemption respected cleanly.");

// 3. Local parametric refinement test
const tvBase = PRESET_LIST.find((p) => p.key === "tv_console")!.blueprint;
const refined = generateOrRefineLocalParametric({
  prompt: "Make it 30cm wider, add a middle divider, and switch to 12mm plywood",
  mode: "refine",
  currentBlueprint: tvBase,
  hasImage: true,
});
const refinedVal = validateBlueprint(refined);
assert.equal(refined.metadata.overallWidthMm, 1900, "Refined TV console should be 1900mm wide");
assert.equal(refinedVal.summary.errors, 0, "Refined TV console must have 0 structural errors");
assert.equal(refinedVal.summary.warnings, 0, "Refined TV console must have 0 span warnings");
assert.ok(Boolean(refined.metadata.inferredScaleNote), "Refined image prompt must include inferredScaleNote");
console.log(
  `[PASS] Local parametric refinement: ${refined.metadata.overallWidthMm}mm wide, ${
    refined.parts.filter((p) => p.role === "divider").length
  } dividers, errors=${refinedVal.summary.errors}, warnings=${refinedVal.summary.warnings}`
);

// 4. 2D Cut-List Disjointness, Kerf, and Grain-Lock Verification
for (const entry of PRESET_LIST) {
  const locked = optimizeCutList(entry.blueprint, {
    kerfMm: 3.2,
    trimMm: 5,
    respectGrain: true,
  });
  for (const matOpt of locked.sheetsByMaterial) {
    for (const sheet of matOpt.sheets) {
      // Check pairwise non-overlap and kerf margin >= 3.1mm
      for (let i = 0; i < sheet.placements.length; i++) {
        const a = sheet.placements[i];
        assert.ok(a.xMm >= sheet.trimMm - 0.01, "Placement must respect left trim");
        assert.ok(a.yMm >= sheet.trimMm - 0.01, "Placement must respect top trim");
        assert.ok(
          a.xMm + a.placedLengthMm <= sheet.stockLengthMm - sheet.trimMm + 0.01,
          "Placement must fit inside right trim"
        );
        assert.ok(
          a.yMm + a.placedWidthMm <= sheet.stockWidthMm - sheet.trimMm + 0.01,
          "Placement must fit inside bottom trim"
        );
        if (matOpt.material.woodGrain && a.grainDirection === "length") {
          assert.equal(a.rotated, false, `Grain-locked length part ${a.partId} must not rotate`);
        }
        for (let j = i + 1; j < sheet.placements.length; j++) {
          const b = sheet.placements[j];
          const sepX = Math.max(b.xMm - (a.xMm + a.placedLengthMm), a.xMm - (b.xMm + b.placedLengthMm));
          const sepY = Math.max(b.yMm - (a.yMm + a.placedWidthMm), a.yMm - (b.yMm + b.placedWidthMm));
          const maxSep = Math.max(sepX, sepY);
          assert.ok(
            maxSep >= sheet.kerfMm - 0.1,
            `Parts ${a.partId} and ${b.partId} on sheet ${sheet.sheetIndex} must be separated by at least kerf (${maxSep}mm < ${sheet.kerfMm}mm)`
          );
        }
      }
    }
  }
}
console.log("[PASS] 2D Guillotine non-overlap, trim, kerf separation, and grain-lock assertions passed across all presets.");

// 5. Direct /api/generate GET and POST route verification
async function verifyApiRoute() {
  const getRes = await GET();
  assert.equal(getRes.status, 200, "GET /api/generate must return 200");
  const getJson = (await getRes.json()) as { geminiConfigured: boolean; model: string };
  assert.equal(typeof getJson.geminiConfigured, "boolean");
  assert.equal(
    getJson.model,
    process.env.GEMINI_MODEL || "gemini-4-hydrogen",
    "Default model must be gemini-4-hydrogen"
  );

  const postReq = new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Make it 30cm wider, add a middle divider, and switch to 12mm plywood",
      mode: "refine",
      currentBlueprint: tvBase,
    }),
  });
  const postRes = await POST(postReq);
  assert.equal(postRes.status, 200, "POST /api/generate must return 200");
  const postJson = (await postRes.json()) as {
    blueprint: FurnitureBlueprint;
    validation: { summary: { errors: number } };
    engine: string;
  };
  assert.equal(postJson.blueprint.metadata.overallWidthMm, 1900);
  assert.equal(postJson.validation.summary.errors, 0);
  assert.equal(postJson.engine, "local_parametric");
  console.log("[PASS] Direct /api/generate GET & POST verification passed cleanly.");

  // 6. classifyGeminiError checks (quota exhaustion, rate limit, abort, invalid key)
  const quotaErr = classifyGeminiError(
    new Error(
      "429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric 'GenerateContentRequestsPerDayFreeTier'"
    )
  );
  assert.equal(quotaErr.code, "quota_exhausted");

  const rateErr = classifyGeminiError(
    new Error("429 Rate limit exceeded per minute. Please retry in 18s.")
  );
  assert.equal(rateErr.code, "rate_limited");
  assert.equal(rateErr.retryAfterSec, 18);

  const cancelErr = classifyGeminiError(
    new DOMException("The operation was aborted", "AbortError")
  );
  assert.equal(cancelErr.code, "cancelled");

  const keyErr = classifyGeminiError(
    new Error("401 API_KEY_INVALID: API key not valid")
  );
  assert.equal(keyErr.code, "invalid_api_key");
  console.log("[PASS] Quota exhaustion, rate limit, cancellation & API key classification verified.");

  // 7. NDJSON streaming /api/generate verification
  const streamReq = new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Make it 30cm wider, add a middle divider, and switch to 12mm plywood",
      mode: "refine",
      currentBlueprint: tvBase,
      stream: true,
    }),
  });
  const streamRes = await POST(streamReq);
  assert.equal(streamRes.status, 200, "Streaming POST /api/generate must return 200");
  assert.ok(
    (streamRes.headers.get("content-type") || "").includes("application/x-ndjson"),
    "Streaming response must set application/x-ndjson"
  );
  const ndjsonText = await streamRes.text();
  const events = ndjsonText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as GenerateStreamEvent);

  const stages = events
    .filter((e): e is Extract<GenerateStreamEvent, { type: "log" }> => e.type === "log")
    .map((e) => e.stage);
  for (const expected of ["prepare", "ai_stream", "schema_parse", "validate", "finalize"] as const) {
    assert.ok(stages.includes(expected), `Stream must emit log stage "${expected}"`);
  }
  const resultEvent = events.find(
    (e): e is Extract<GenerateStreamEvent, { type: "result" }> => e.type === "result"
  );
  assert.ok(resultEvent, "Stream must emit terminal result event");
  assert.equal(resultEvent.payload.blueprint.metadata.overallWidthMm, 1900);
  assert.equal(resultEvent.payload.validation.summary.errors, 0);
  console.log(`[PASS] Streaming NDJSON /api/generate emitted ${events.length} events and finalized cleanly.`);

  // 8. 503 UNAVAILABLE classification & friendly message verification
  const raw503JsonErr = Object.assign(
    new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}}'
    ),
    { status: 503 }
  );
  const classified503 = classifyGeminiError(raw503JsonErr);
  assert.equal(classified503.code, "service_unavailable");
  assert.equal(classified503.status, 503);
  assert.equal(classified503.message, SERVICE_UNAVAILABLE_USER_MESSAGE);
  assert.ok(
    !classified503.message.includes('{"error"'),
    "Friendly 503 message must never expose raw JSON"
  );

  // 9. Exponential backoff with jitter (retries ONLY 503/429, never 400/401)
  assert.equal(computeBackoffDelayMs(0, 1500, () => 0.5), 1500);
  assert.equal(computeBackoffDelayMs(1, 1500, () => 0.5), 3000);
  assert.equal(computeBackoffDelayMs(2, 1500, () => 0.5), 6000);
  const jitterLow = computeBackoffDelayMs(0, 1500, () => 0);
  const jitterHigh = computeBackoffDelayMs(0, 1500, () => 1);
  assert.ok(jitterLow >= 1200 && jitterHigh <= 1800 && jitterLow < jitterHigh, "Jitter must vary within +/-20%");

  const err400 = Object.assign(new Error('{"error":{"code":400,"message":"Invalid argument"}}'), { status: 400 });
  const err401 = Object.assign(new Error("401 UNAUTHENTICATED: API key not valid"), { status: 401 });
  const err429 = Object.assign(new Error("429 Too Many Requests"), { status: 429 });
  assert.equal(isRetryableTransientError(raw503JsonErr), true);
  assert.equal(isRetryableTransientError(err429), true);
  assert.equal(isRetryableTransientError(err400), false);
  assert.equal(isRetryableTransientError(err401), false);

  // 9a. 503 recovers on 3rd attempt with recorded exponential backoff delays
  const recordedDelays: number[] = [];
  let transient503Calls = 0;
  const recovered = await retryWithBackoff(
    async () => {
      transient503Calls += 1;
      if (transient503Calls < 3) throw raw503JsonErr;
      return "ok-after-503";
    },
    {
      maxAttempts: 3,
      baseDelayMs: 1500,
      randomFn: () => 0.5,
      sleepFn: async (ms) => {
        recordedDelays.push(ms);
      },
    }
  );
  assert.equal(recovered, "ok-after-503");
  assert.equal(transient503Calls, 3);
  assert.deepEqual(recordedDelays, [1500, 3000]);

  // 9b. 429 retries up to 3 attempts
  let transient429Calls = 0;
  const recovered429 = await retryWithBackoff(
    async () => {
      transient429Calls += 1;
      if (transient429Calls < 2) throw err429;
      return "ok-after-429";
    },
    { maxAttempts: 3, sleepFn: async () => {} }
  );
  assert.equal(recovered429, "ok-after-429");
  assert.equal(transient429Calls, 2);

  // 9c. 400 and 401 NEVER retry
  let calls400 = 0;
  await assert.rejects(
    retryWithBackoff(
      async () => {
        calls400 += 1;
        throw err400;
      },
      { maxAttempts: 3, sleepFn: async () => {} }
    )
  );
  assert.equal(calls400, 1, "400 Bad Request must never be retried");

  let calls401 = 0;
  await assert.rejects(
    retryWithBackoff(
      async () => {
        calls401 += 1;
        throw err401;
      },
      { maxAttempts: 3, sleepFn: async () => {} }
    )
  );
  assert.equal(calls401, 1, "401 Unauthorized must never be retried");
  console.log("[PASS] Exponential backoff with jitter verified (retries 503/429 up to 3 attempts, never retries 400/401).");

  // 10. Automatic Model Fallback Chain (primary <-> gemini-3.5-flash-lite)
  assert.deepEqual(buildGeminiModelFallbackChain(undefined), [
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
  ]);
  assert.deepEqual(buildGeminiModelFallbackChain("gemini-4-hydrogen"), [
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
  ]);
  assert.deepEqual(buildGeminiModelFallbackChain("gemini-3.5-flash-lite"), [
    "gemini-3.5-flash-lite",
    "gemini-4-hydrogen",
  ]);

  // 10a. Forward fallback: gemini-4-hydrogen (3x 503) -> gemini-3.5-flash-lite (succeeds)
  const attemptedForward: string[] = [];
  const forwardFallback = await executeWithModelFallback(
    async (model) => {
      attemptedForward.push(model);
      if (model === "gemini-4-hydrogen") throw raw503JsonErr;
      return `served-by-${model}`;
    },
    {
      models: buildGeminiModelFallbackChain("gemini-4-hydrogen"),
      maxAttempts: 3,
      sleepFn: async () => {},
    }
  );
  assert.equal(forwardFallback.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(forwardFallback.usedFallback, true);
  assert.deepEqual(attemptedForward, [
    "gemini-4-hydrogen",
    "gemini-4-hydrogen",
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
  ]);

  // 10b. Reverse fallback: gemini-3.5-flash-lite (3x 503) -> gemini-4-hydrogen (succeeds)
  const attemptedReverse: string[] = [];
  const reverseFallback = await executeWithModelFallback(
    async (model) => {
      attemptedReverse.push(model);
      if (model === "gemini-3.5-flash-lite") throw raw503JsonErr;
      return `served-by-${model}`;
    },
    {
      models: buildGeminiModelFallbackChain("gemini-3.5-flash-lite"),
      maxAttempts: 3,
      sleepFn: async () => {},
    }
  );
  assert.equal(reverseFallback.modelUsed, "gemini-4-hydrogen");
  assert.equal(reverseFallback.usedFallback, true);
  assert.equal(attemptedReverse.length, 4);

  // 10c. Client error (401) must NOT fall back to secondary model
  const attempted401: string[] = [];
  await assert.rejects(
    executeWithModelFallback(
      async (model) => {
        attempted401.push(model);
        throw err401;
      },
      {
        models: buildGeminiModelFallbackChain("gemini-4-hydrogen"),
        maxAttempts: 3,
        sleepFn: async () => {},
      }
    )
  );
  assert.deepEqual(attempted401, ["gemini-4-hydrogen"]);
  console.log("[PASS] Automatic model fallback chain verified in both directions (and skipped on 400/401).");

  // 11. Peak compute load thinkingLevel & end-to-end generateOrRefineWithGemini verification
  assert.equal(getThinkingLevelForRequest("generate", "initial"), ThinkingLevel.MEDIUM);
  assert.equal(getThinkingLevelForRequest("refine", "initial"), ThinkingLevel.LOW);
  assert.equal(getThinkingLevelForRequest("generate", "repair"), ThinkingLevel.MEDIUM);
  assert.equal(getThinkingLevelForRequest("refine", "repair"), ThinkingLevel.LOW);

  const capturedCalls: Array<{ model: string; thinkingLevel: unknown }> = [];
  const validBlueprintJson = JSON.stringify(PRESET_LIST[0].blueprint);
  const makeMockStream = () =>
    (async function* () {
      yield {
        text: validBlueprintJson,
        usageMetadata: {
          promptTokenCount: 120,
          thoughtsTokenCount: 40,
          candidatesTokenCount: 200,
          totalTokenCount: 360,
        },
      };
    })();

  const mockClient: GeminiClientLike = {
    models: {
      generateContentStream: async (req: {
        model: string;
        config?: { thinkingConfig?: { thinkingLevel?: unknown } };
      }) => {
        capturedCalls.push({
          model: req.model,
          thinkingLevel: req.config?.thinkingConfig?.thinkingLevel,
        });
        if (req.model === "gemini-4-hydrogen") {
          throw raw503JsonErr;
        }
        return makeMockStream();
      },
    } as unknown as GeminiClientLike["models"],
  };

  // End-to-end initial generation: 3x 503 on gemini-4-hydrogen -> falls back to gemini-3.5-flash-lite with MEDIUM thinking
  const genRes = await generateOrRefineWithGemini({
    prompt: "Build a walnut bookshelf",
    mode: "generate",
    apiKey: "test-key",
    models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
    client: mockClient,
    retryOptions: { sleepFn: async () => {} },
  });
  assert.equal(genRes.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(genRes.usedFallback, true);
  assert.equal(capturedCalls.length, 4);
  assert.ok(
    capturedCalls.every((c) => c.thinkingLevel === ThinkingLevel.MEDIUM),
    "Initial generation must use ThinkingLevel.MEDIUM"
  );

  // End-to-end follow-up edit ("refine"): uses ThinkingLevel.LOW
  capturedCalls.length = 0;
  const refineRes = await generateOrRefineWithGemini({
    prompt: "Add an extra shelf",
    mode: "refine",
    currentBlueprint: PRESET_LIST[0].blueprint,
    apiKey: "test-key",
    models: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
    client: mockClient,
    retryOptions: { sleepFn: async () => {} },
  });
  assert.equal(refineRes.modelUsed, "gemini-3.5-flash-lite");
  assert.equal(refineRes.usedFallback, false);
  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0].thinkingLevel, ThinkingLevel.LOW);

  // End-to-end total 503 exhaustion across all models in fallback chain
  const always503Client: GeminiClientLike = {
    models: {
      generateContentStream: async () => {
        throw raw503JsonErr;
      },
    } as unknown as GeminiClientLike["models"],
  };
  let caught503: unknown;
  try {
    await generateOrRefineWithGemini({
      prompt: "Build a credenza",
      mode: "generate",
      apiKey: "test-key",
      models: ["gemini-4-hydrogen", "gemini-3.5-flash-lite"],
      client: always503Client,
      retryOptions: { sleepFn: async () => {} },
    });
  } catch (err) {
    caught503 = err;
  }
  assert.ok(caught503, "Exhausting all retries and fallbacks must throw");
  const final503Info = classifyGeminiError(caught503);
  assert.equal(final503Info.code, "service_unavailable");
  assert.equal(final503Info.status, 503);
  assert.equal(final503Info.message, SERVICE_UNAVAILABLE_USER_MESSAGE);
  console.log("[PASS] ThinkingLevel (MEDIUM/LOW), end-to-end 503 failover, and friendly 503 exhaustion verified.");
}

async function verifyUniversalAndSteelTests() {
  // 1. All 10 presets covering every domain
  assert.equal(PRESET_LIST.length, 10, "PRESET_LIST must expose 10 verified builds");
  const categories = new Set(PRESET_LIST.map((p) => p.category));
  for (const requiredCat of [
    "furniture",
    "paper_craft",
    "steel_structure",
    "building",
  ] as const) {
    assert.ok(categories.has(requiredCat), `PRESET_LIST must cover ${requiredCat}`);
  }

  // 2. Detailed steel portal frame physical connection plates & itemized fastenerBreakdown
  const steelEntry = PRESET_LIST.find((p) => p.key === "steel_portal_frame");
  assert.ok(steelEntry, "steel_portal_frame preset must exist");
  const steelBp = steelEntry.blueprint;
  const steelCut = optimizeCutList(steelBp, { kerfMm: 3.2, trimMm: 5, respectGrain: true });
  const steelBom = computeBOM(steelBp, steelCut);
  assert.ok(
    steelBp.parts.some((p) => p.role === "base_plate") &&
      steelBp.parts.some((p) => p.role === "gusset_plate") &&
      steelBp.parts.some((p) => p.role === "splice_plate") &&
      steelBp.parts.some((p) => p.shape === "i_beam"),
    "Steel portal frame must include base/gusset/splice plates and i_beam members"
  );
  assert.ok(
    steelBom.fastenerBreakdown.bolts > 0 &&
      steelBom.fastenerBreakdown.nuts > 0 &&
      steelBom.fastenerBreakdown.washers > 0 &&
      steelBom.fastenerBreakdown.rivets > 0 &&
      steelBom.fastenerBreakdown.screws > 0,
    "Steel portal frame BOM must itemize bolts, nuts, washers, rivets, and screws"
  );
  console.log(
    `[PASS] Steel connection detail verified: bolts=${steelBom.fastenerBreakdown.bolts}, nuts=${steelBom.fastenerBreakdown.nuts}, washers=${steelBom.fastenerBreakdown.washers}, rivets=${steelBom.fastenerBreakdown.rivets}, screws=${steelBom.fastenerBreakdown.screws}`
  );

  // 3. 3D SAT gable triangle vs flush roof pass + penetrating rafter failure + paper 0.5mm overlap failure
  const gableCleanBp: FurnitureBlueprint = {
    metadata: {
      name: "SAT Gable Flush Test",
      description: "Flush roof slope sitting directly on gable triangle",
      category: "building",
      overallWidthMm: 2000,
      overallDepthMm: 2000,
      overallHeightMm: 1500,
      units: "m",
      difficulty: "beginner",
    },
    materials: [
      {
        id: "mat-wall",
        name: "Timber Panel",
        type: "sheet",
        thicknessMm: 100,
        stockWidthMm: 1220,
        stockLengthMm: 2440,
        colorHex: "#D4A373",
        woodGrain: false,
      },
    ],
    parts: [
      {
        id: "base",
        label: "Base Slab",
        role: "slab",
        materialId: "mat-wall",
        shape: "box",
        lengthMm: 2000,
        widthMm: 2000,
        thicknessMm: 200,
        position: [0, 100, 0],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "gable-front",
        label: "Front Gable Wall",
        role: "gable",
        materialId: "mat-wall",
        shape: "gable",
        lengthMm: 2000,
        widthMm: 1000,
        thicknessMm: 100,
        position: [0, 700, 0],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
    ],
    connections: [],
    assemblySteps: [
      { stepNumber: 1, title: "Step 1", instruction: "Build base", partIds: ["base", "gable-front"] },
    ],
  };

  // Roof slope flush onto gable triangle: slope rises 1000mm over 1000mm half-span (45 deg)
  const alpha45 = Math.atan2(1000, 1000);
  const s45 = Math.sin(alpha45);
  const c45 = Math.cos(alpha45);
  const roofThick = 80;
  gableCleanBp.parts.push({
    id: "roof-flush",
    label: "Flush Roof",
    role: "roof",
    materialId: "mat-wall",
    shape: "box",
    lengthMm: Math.hypot(1000, 1000),
    widthMm: 1000,
    thicknessMm: roofThick,
    position: [-500 - (roofThick / 2) * s45, 700 + (roofThick / 2) * c45, 0],
    rotation: [0, 0, alpha45],
    grainDirection: "none",
    edgeBanding: { top: false, bottom: false, left: false, right: false },
    assemblyStep: 2,
  });
  const satCleanRes = validateBlueprint(gableCleanBp);
  assert.equal(satCleanRes.summary.errors, 0, "Flush roof over gable triangle must pass 3D SAT with 0 errors");

  // Push roof downward so it penetrates through the gable triangle
  const gablePenBp = structuredClone(gableCleanBp);
  gablePenBp.parts[2].position = [-500 + 80 * s45, 700 - 80 * c45, 0];
  const satPenRes = validateBlueprint(gablePenBp);
  assert.ok(
    satPenRes.issues.some((i) => i.type === "collision"),
    "3D SAT must flag beam penetrating through gable triangle"
  );

  // Paper craft 0.5mm overlap detection
  const paperEntry = PRESET_LIST.find((p) => p.key === "paper_cottage");
  assert.ok(paperEntry, "paper_cottage preset must exist");
  const paperOverlap = structuredClone(paperEntry.blueprint);
  const pLeft = paperOverlap.parts.find((p) => p.id === "wall-left-sill");
  assert.ok(pLeft, "paper_cottage wall-left-sill part must exist");
  pLeft.position[0] += 0.55;
  const paperCollRes = validateBlueprint(paperOverlap);
  assert.ok(
    paperCollRes.issues.some((i) => i.type === "collision"),
    "Validator must detect ~0.5mm cardstock collision"
  );
  console.log("[PASS] 3D SAT gable flush/penetration and cardstock collision checks passed.");

  // 4. Local parametric generator checks across all new domains
  const paperGen = generateOrRefineLocalParametric({
    prompt: "A4 paper craft lantern 12cm x 12cm x 22cm",
    mode: "generate",
  });
  assert.equal(paperGen.metadata.category, "paper_craft");
  assert.equal(validateBlueprint(paperGen).summary.errors, 0);
  assert.equal(
    optimizeCutList(paperGen, { kerfMm: 3.2, trimMm: 5, respectGrain: true }).oversizedParts.length,
    0
  );

  const rivetSteelGen = generateOrRefineLocalParametric({
    prompt: "8m x 10m 3-bay riveted steel frame warehouse",
    mode: "generate",
  });
  assert.equal(rivetSteelGen.metadata.category, "steel_structure");
  const rivetBom = computeBOM(
    rivetSteelGen,
    optimizeCutList(rivetSteelGen, { kerfMm: 3.2, trimMm: 5, respectGrain: true })
  );
  assert.ok(rivetBom.fastenerBreakdown.rivets > 0, "Riveted prompt must produce rivets");
  assert.equal(validateBlueprint(rivetSteelGen).summary.errors, 0);

  const boltedSteelGen = generateOrRefineLocalParametric({
    prompt: "all bolted steel frame workshop 6m x 9m",
    mode: "generate",
  });
  assert.equal(boltedSteelGen.metadata.category, "steel_structure");
  const boltedBom = computeBOM(
    boltedSteelGen,
    optimizeCutList(boltedSteelGen, { kerfMm: 3.2, trimMm: 5, respectGrain: true })
  );
  assert.ok(boltedBom.fastenerBreakdown.bolts > 0 && boltedBom.fastenerBreakdown.nuts > 0);
  assert.equal(boltedBom.fastenerBreakdown.rivets, 0, "All bolted prompt must replace rivets with bolts");
  assert.equal(validateBlueprint(boltedSteelGen).summary.errors, 0);

  const brickHouseGen = generateOrRefineLocalParametric({
    prompt: "6m x 7m brick gable house",
    mode: "generate",
  });
  assert.equal(brickHouseGen.metadata.category, "building");
  const brickCut = optimizeCutList(brickHouseGen, { kerfMm: 3.2, trimMm: 5, respectGrain: true });
  assert.ok(brickCut.bulkByMaterial.some((b) => b.material.type === "concrete"));
  assert.ok(brickCut.bulkByMaterial.some((b) => b.material.type === "masonry"));
  assert.equal(validateBlueprint(brickHouseGen).summary.errors, 0);

  const threeStoryGen = generateOrRefineLocalParametric({
    prompt: "3-story modern glass building 8m x 6m",
    mode: "generate",
  });
  assert.equal(threeStoryGen.metadata.category, "building");
  assert.equal(
    threeStoryGen.parts.filter((p) => p.id.startsWith("slab-")).length,
    4
  );
  assert.equal(validateBlueprint(threeStoryGen).summary.errors, 0);

  console.log("[PASS] Multi-domain local parametric generation checks passed across all domains.");

  // Phase 1: Workshop tools prompt builder
  const workshopPrompt = buildWorkshopToolsPrompt({
    ownedTools: ["circular_saw", "pocket_hole_jig"],
    stockStandard: "imperial",
    preferredUnits: "in",
  });
  assert.ok(workshopPrompt.includes("2438"), "Imperial stock standard must mention 2438mm sheet length");
  assert.ok(workshopPrompt.includes("pocket_screw"), "Owned pocket-hole jig must enable pocket_screw");
  assert.ok(workshopPrompt.includes('metadata.units="in"'), "Preferred units must set metadata.units=\"in\"");
  assert.ok(
    workshopPrompt.includes("Avoid custom welded steel tubing"),
    "Excluding welder must avoid welded steel tubing"
  );
  assert.ok(!workshopPrompt.includes("dado"), "Excluding router_dado must not list dado as allowed");
  console.log("[PASS] buildWorkshopToolsPrompt constrains stock standard, units, and tool joinery cleanly.");

  // Phase 1: Guest quota cookie serialization & stale-day reset
  const serialized = serializeGuestQuotaCookie(2);
  const parsedToday = parseGuestQuotaCookie(serialized);
  assert.equal(parsedToday.count, 2, "Guest quota cookie round-trip must preserve count");
  const parsedStale = parseGuestQuotaCookie("2020-01-01:9");
  assert.equal(parsedStale.count, 0, "Stale guest quota cookie must reset to 0");
  console.log("[PASS] Guest quota cookie round-trip & stale-day reset verified.");

  // Phase 1: /api/profile, /api/projects, and /api/generate workshop units propagation
  const profileRes = await profileGET(new NextRequest("http://localhost:3000/api/profile"));
  assert.equal(profileRes.status, 200, "GET /api/profile must return 200");
  const profileJson = (await profileRes.json()) as {
    supabaseConfigured: boolean;
    authenticated: boolean;
    profile: { preferredUnits: string; ownedTools: string[] };
    quota: { limitToday: number; remainingToday: number };
  };
  assert.equal(typeof profileJson.supabaseConfigured, "boolean");
  assert.equal(profileJson.authenticated, false);
  assert.equal(profileJson.profile.preferredUnits, "mm");
  assert.ok(profileJson.quota.limitToday >= 1);

  const projectsRes = await projectsGET();
  assert.equal(
    projectsRes.status,
    profileJson.supabaseConfigured ? 401 : 503,
    "GET /api/projects must return 401 when Supabase is configured (unauthenticated) or 503 when unconfigured"
  );

  const imperialGenReq = new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt: "Create a compact bedside table",
      mode: "generate",
      workshopTools: ["circular_saw", "pocket_hole_jig"],
      stockStandard: "imperial",
      preferredUnits: "in",
    }),
  });
  const imperialGenRes = await POST(imperialGenReq);
  assert.equal(imperialGenRes.status, 200);
  const imperialGenJson = (await imperialGenRes.json()) as {
    blueprint: FurnitureBlueprint;
    validation: { summary: { errors: number } };
  };
  assert.equal(
    imperialGenJson.blueprint.metadata.units,
    "in",
    "POST /api/generate must propagate preferredUnits='in'"
  );
  assert.equal(imperialGenJson.validation.summary.errors, 0);
  console.log("[PASS] Phase 1 API routes (/api/profile, /api/projects, workshop units) verified cleanly.");
}

verifyApiRoute()
  .then(() => verifyUniversalAndSteelTests())
  .then(() => {
    console.log("\nALL CORE VERIFICATIONS PASSED!");
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
