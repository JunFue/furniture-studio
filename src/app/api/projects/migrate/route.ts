import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { uploadReferenceImageToStorage } from "@/lib/supabase/quota";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { validateBlueprint } from "@/lib/validator";
import { FurnitureBlueprintSchema } from "@/types/furniture";

const LocalProjectMigrationItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  blueprint: FurnitureBlueprintSchema,
  referenceImageDataUrl: z.string().optional(),
  scaleAnchor: z
    .object({
      widthMm: z.number().positive().optional(),
      depthMm: z.number().positive().optional(),
      heightMm: z.number().positive().optional(),
    })
    .optional(),
  history: z.array(z.any()).default([]),
});

const MigrateRequestSchema = z.object({
  projects: z.array(LocalProjectMigrationItemSchema).max(50),
});

export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase cloud persistence is not configured." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = MigrateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid migration payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    let migratedCount = 0;
    let skippedCount = 0;

    for (const item of parsed.data.projects) {
      // Idempotent dedupe by (user_id, local_id)
      const { data: existing } = await supabase
        .from("projects")
        .select("id")
        .eq("user_id", user.id)
        .eq("local_id", item.id)
        .maybeSingle();

      if (existing) {
        skippedCount += 1;
        continue;
      }

      const now = new Date().toISOString();
      const { data: inserted, error } = await supabase
        .from("projects")
        .insert({
          user_id: user.id,
          local_id: item.id,
          name: item.name,
          description: item.blueprint.metadata.description,
          blueprint: item.blueprint,
          scale_anchor: item.scaleAnchor ?? null,
          history: item.history,
          version_count: 1,
          created_at: item.createdAt || now,
          updated_at: item.updatedAt || now,
        })
        .select("id")
        .single();

      if (error || !inserted) continue;

      const projectId = String(inserted.id);

      if (item.referenceImageDataUrl?.startsWith("data:image/")) {
        const uploaded = await uploadReferenceImageToStorage({
          supabase,
          userId: user.id,
          projectId,
          dataUrl: item.referenceImageDataUrl,
        });
        if (uploaded) {
          await supabase
            .from("projects")
            .update({ reference_image_path: uploaded })
            .eq("id", projectId);
        }
      }

      const val = validateBlueprint(item.blueprint);
      await supabase.from("project_versions").insert({
        project_id: projectId,
        user_id: user.id,
        version_number: 1,
        label: "v1 · Migrated from Browser Library",
        prompt: "Imported from guest LocalStorage",
        engine: "migrated",
        blueprint: item.blueprint,
        validation_errors: val.summary.errors,
        validation_warnings: val.summary.warnings,
      });

      migratedCount += 1;
    }

    return NextResponse.json({
      migratedCount,
      skippedCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Migration failed" },
      { status: 500 }
    );
  }
}
