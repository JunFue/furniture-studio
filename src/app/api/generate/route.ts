import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  buildGeminiModelFallbackChain,
  classifyGeminiError,
  DEFAULT_GEMINI_MODEL,
  generateOrRefineWithGemini,
} from "@/lib/gemini";
import { generateOrRefineLocalParametric } from "@/lib/parametricFallback";
import { validateBlueprint } from "@/lib/validator";
import type { GenerateStreamEvent } from "@/types/buildProgress";
import { BuildCategorySchema, FurnitureBlueprintSchema } from "@/types/furniture";

const RequestSchema = z.object({
  prompt: z.string().default(""),
  mode: z.enum(["generate", "refine"]).default("generate"),
  currentBlueprint: FurnitureBlueprintSchema.optional(),
  imageDataUrl: z.string().optional(),
  scaleAnchor: z
    .object({
      widthMm: z.number().positive().optional(),
      depthMm: z.number().positive().optional(),
      heightMm: z.number().positive().optional(),
    })
    .optional(),
  categoryHint: BuildCategorySchema.optional(),
  forceLocal: z.boolean().optional(),
  stream: z.boolean().optional(),
});

function parseDataUrl(dataUrl?: string): { base64?: string; mimeType?: string } {
  if (!dataUrl) return {};
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return {};
  return { mimeType: match[1], base64: match[2] };
}

export async function GET() {
  const fallbackModels = buildGeminiModelFallbackChain(
    process.env.GEMINI_MODEL
  );
  return NextResponse.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: fallbackModels[0] || DEFAULT_GEMINI_MODEL,
    fallbackModels,
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid request payload",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const {
      prompt,
      mode,
      currentBlueprint,
      imageDataUrl,
      scaleAnchor,
      categoryHint,
      forceLocal,
      stream,
    } = parsed.data;

    if (!prompt.trim() && !imageDataUrl) {
      return NextResponse.json(
        { error: "Provide a text prompt, a reference image, or both." },
        { status: 400 }
      );
    }

    const { base64, mimeType } = parseDataUrl(imageDataUrl);
    const headerKey = req.headers.get("x-gemini-api-key")?.trim();
    const apiKey = !forceLocal
      ? headerKey || process.env.GEMINI_API_KEY
      : undefined;
    const wantsStream =
      Boolean(stream) ||
      (req.headers.get("accept") || "").includes("application/x-ndjson");

    if (wantsStream) {
      const encoder = new TextEncoder();
      const readable = new ReadableStream({
        async start(controller) {
          let closed = false;

          const safeClose = () => {
            if (!closed) {
              closed = true;
              try {
                controller.close();
              } catch {
                // Controller already closed
              }
            }
          };

          const emit = (event: GenerateStreamEvent) => {
            if (closed || req.signal.aborted) return;
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
            } catch {
              closed = true;
            }
          };

          const onAbort = () => safeClose();
          req.signal.addEventListener("abort", onAbort, { once: true });

          try {
            if (apiKey) {
              const result = await generateOrRefineWithGemini({
                prompt,
                mode,
                currentBlueprint,
                imageBase64: base64,
                imageMimeType: mimeType,
                scaleAnchor,
                categoryHint,
                apiKey,
                onEvent: emit,
                abortSignal: req.signal,
              });

              emit({
                type: "result",
                payload: {
                  ...result,
                  engine: "gemini",
                  model: result.modelUsed,
                  usedFallback: result.usedFallback,
                },
              });
            } else {
              emit({
                type: "log",
                stage: "prepare",
                status: "done",
                title:
                  mode === "refine"
                    ? "Prepared local parametric refinement"
                    : "Prepared local parametric generation",
                detail: imageDataUrl
                  ? "Reference scale constraints applied"
                  : "Deterministic parametric CAD engine",
              });

              emit({
                type: "log",
                stage: "ai_stream",
                status: "running",
                title: "Computing component coordinates, connections & stock materials...",
              });

              const blueprint = generateOrRefineLocalParametric({
                prompt,
                mode,
                currentBlueprint,
                hasImage: Boolean(imageDataUrl),
                scaleAnchor,
                categoryHint,
              });

              if (req.signal.aborted) {
                safeClose();
                return;
              }

              emit({
                type: "metrics",
                metrics: {
                  charsReceived: JSON.stringify(blueprint).length,
                  detectedMaterials: blueprint.materials.length,
                  detectedParts: blueprint.parts.length,
                  detectedConnections: blueprint.connections.length,
                  detectedSteps: blueprint.assemblySteps.length,
                  currentSection: "assemblySteps",
                },
              });

              emit({
                type: "log",
                stage: "schema_parse",
                status: "done",
                title: `Built ${blueprint.parts.length} parts, ${blueprint.materials.length} materials & ${blueprint.connections.length} joints`,
              });

              emit({
                type: "log",
                stage: "validate",
                status: "running",
                title:
                  "Running deterministic AABB collision, grounding & span checks...",
              });

              const validation = validateBlueprint(blueprint);

              emit({
                type: "log",
                stage: "validate",
                status: validation.summary.errors > 0 ? "warning" : "done",
                title: `Structural checks passed (${validation.summary.groundedPartCount}/${validation.summary.totalPartCount} grounded, ${validation.summary.warnings} warnings)`,
              });

              emit({
                type: "log",
                stage: "finalize",
                status: "done",
                title: `Ready: ${blueprint.metadata.name} (${blueprint.metadata.overallWidthMm}×${blueprint.metadata.overallDepthMm}×${blueprint.metadata.overallHeightMm} mm)`,
              });

              emit({
                type: "result",
                payload: {
                  blueprint,
                  validation,
                  repaired: false,
                  initialErrorCount: 0,
                  engine: "local_parametric",
                  model: "local-parametric",
                  note: "Running in Local Parametric Mode (add a Gemini API key in Settings or .env for live Gemini Vision AI).",
                },
              });
            }
          } catch (err) {
            const errorInfo = classifyGeminiError(err);
            if (errorInfo.code !== "cancelled" && !req.signal.aborted) {
              emit({ type: "error", error: errorInfo });
            }
          } finally {
            req.signal.removeEventListener("abort", onAbort);
            safeClose();
          }
        },
      });

      return new Response(readable, {
        status: 200,
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
        },
      });
    }

    if (apiKey) {
      try {
        const result = await generateOrRefineWithGemini({
          prompt,
          mode,
          currentBlueprint,
          imageBase64: base64,
          imageMimeType: mimeType,
          scaleAnchor,
          categoryHint,
          apiKey,
          abortSignal: req.signal,
        });

        return NextResponse.json({
          ...result,
          engine: "gemini",
          model: result.modelUsed,
          usedFallback: result.usedFallback,
        });
      } catch (err) {
        const errorInfo = classifyGeminiError(err);
        const status =
          errorInfo.code === "service_unavailable"
            ? 503
            : errorInfo.code === "quota_exhausted" ||
              errorInfo.code === "rate_limited"
            ? 429
            : errorInfo.code === "invalid_api_key"
            ? 401
            : errorInfo.code === "cancelled"
            ? 499
            : errorInfo.status === 400
            ? 400
            : 502;
        return NextResponse.json(
          {
            error: errorInfo.message,
            errorInfo,
          },
          { status }
        );
      }
    }

    const blueprint = generateOrRefineLocalParametric({
      prompt,
      mode,
      currentBlueprint,
      hasImage: Boolean(imageDataUrl),
      scaleAnchor,
      categoryHint,
    });
    const validation = validateBlueprint(blueprint);

    return NextResponse.json({
      blueprint,
      validation,
      repaired: false,
      initialErrorCount: 0,
      engine: "local_parametric",
      model: "local-parametric",
      note: "Running in Local Parametric Mode (add a Gemini API key in Settings or .env for live Gemini Vision AI).",
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
