import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_GEMINI_MODEL, generateOrRefineWithGemini } from "@/lib/gemini";
import { generateOrRefineLocalParametric } from "@/lib/parametricFallback";
import { validateBlueprint } from "@/lib/validator";
import { FurnitureBlueprintSchema } from "@/types/furniture";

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
  forceLocal: z.boolean().optional(),
});

function parseDataUrl(dataUrl?: string): { base64?: string; mimeType?: string } {
  if (!dataUrl) return {};
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return {};
  return { mimeType: match[1], base64: match[2] };
}

export async function GET() {
  return NextResponse.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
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

    const { prompt, mode, currentBlueprint, imageDataUrl, scaleAnchor, forceLocal } =
      parsed.data;

    if (!prompt.trim() && !imageDataUrl) {
      return NextResponse.json(
        { error: "Provide a text prompt, a reference image, or both." },
        { status: 400 }
      );
    }

    const { base64, mimeType } = parseDataUrl(imageDataUrl);
    const headerKey = req.headers.get("x-gemini-api-key")?.trim();
    const apiKey = !forceLocal ? headerKey || process.env.GEMINI_API_KEY : undefined;

    if (apiKey) {
      try {
        const result = await generateOrRefineWithGemini({
          prompt,
          mode,
          currentBlueprint,
          imageBase64: base64,
          imageMimeType: mimeType,
          scaleAnchor,
          apiKey,
        });

        return NextResponse.json({
          ...result,
          engine: "gemini",
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Gemini generation error";
        return NextResponse.json(
          { error: `Gemini API error: ${message}` },
          { status: 502 }
        );
      }
    }

    const blueprint = generateOrRefineLocalParametric({
      prompt,
      mode,
      currentBlueprint,
      hasImage: Boolean(imageDataUrl),
      scaleAnchor,
    });
    const validation = validateBlueprint(blueprint);

    return NextResponse.json({
      blueprint,
      validation,
      repaired: false,
      initialErrorCount: 0,
      engine: "local_parametric",
      note: "Running in Local Parametric Mode (add a Gemini API key in Settings or .env.local for live Gemini Vision AI).",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
