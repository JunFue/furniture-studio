import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createSignedReferenceImageUrl,
  uploadReferenceImageToStorage,
} from "@/lib/supabase/quota";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { validateBlueprint } from "@/lib/validator";
import {
  FurnitureBlueprintSchema,
  type SavedProject,
} from "@/types/furniture";

const SaveProjectSchema = z.object({
  id: z.string().optional(),
  localId: z.string().optional(),
  name: z.string().min(1).max(160),
  blueprint: FurnitureBlueprintSchema,
  referenceImageDataUrl: z.string().optional(),
  referenceImagePath: z.string().optional(),
  scaleAnchor: z
    .object({
      widthMm: z.number().positive().optional(),
      depthMm: z.number().positive().optional(),
      heightMm: z.number().positive().optional(),
    })
    .optional(),
  history: z.array(z.any()).default([]),
  versionLabel: z.string().optional(),
  versionPrompt: z.string().optional(),
  versionEngine: z.string().optional(),
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET() {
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

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const projects: SavedProject[] = await Promise.all(
    (data ?? []).map(async (row) => {
      const signedUrl = await createSignedReferenceImageUrl(
        supabase,
        row.reference_image_path as string | null
      );
      return {
        id: String(row.id),
        localId: row.local_id ? String(row.local_id) : undefined,
        name: String(row.name),
        createdAt: String(row.created_at),
        updatedAt: String(row.updated_at),
        blueprint: row.blueprint,
        referenceImageDataUrl: signedUrl,
        referenceImagePath: row.reference_image_path
          ? String(row.reference_image_path)
          : undefined,
        scaleAnchor: row.scale_anchor ?? undefined,
        history: Array.isArray(row.history) ? row.history : [],
        storageMode: "cloud",
        versionCount: Number(row.version_count) || 1,
      };
    })
  );

  return NextResponse.json({ projects });
}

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
    const parsed = SaveProjectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid project payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const now = new Date().toISOString();
    const isExistingCloudId = Boolean(input.id && UUID_RE.test(input.id));

    let projectRow: Record<string, unknown> | null = null;
    let nextVersionNumber = 1;

    if (isExistingCloudId && input.id) {
      const { data: existing } = await supabase
        .from("projects")
        .select("id, version_count, reference_image_path")
        .eq("id", input.id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (existing) {
        nextVersionNumber = (Number(existing.version_count) || 1) + 1;
        let imagePath =
          input.referenceImagePath ??
          (existing.reference_image_path as string | null) ??
          null;

        if (input.referenceImageDataUrl?.startsWith("data:image/")) {
          const uploaded = await uploadReferenceImageToStorage({
            supabase,
            userId: user.id,
            projectId: input.id,
            dataUrl: input.referenceImageDataUrl,
          });
          if (uploaded) imagePath = uploaded;
        }

        const { data: updated, error: updateErr } = await supabase
          .from("projects")
          .update({
            name: input.name,
            description: input.blueprint.metadata.description,
            blueprint: input.blueprint,
            reference_image_path: imagePath,
            scale_anchor: input.scaleAnchor ?? null,
            history: input.history,
            version_count: nextVersionNumber,
            updated_at: now,
          })
          .eq("id", input.id)
          .eq("user_id", user.id)
          .select("*")
          .single();

        if (updateErr) {
          return NextResponse.json({ error: updateErr.message }, { status: 500 });
        }
        projectRow = updated as Record<string, unknown>;
      }
    }

    if (!projectRow) {
      const { data: inserted, error: insertErr } = await supabase
        .from("projects")
        .insert({
          user_id: user.id,
          local_id: input.localId ?? null,
          name: input.name,
          description: input.blueprint.metadata.description,
          blueprint: input.blueprint,
          scale_anchor: input.scaleAnchor ?? null,
          history: input.history,
          version_count: 1,
          created_at: now,
          updated_at: now,
        })
        .select("*")
        .single();

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
      projectRow = inserted as Record<string, unknown>;
      nextVersionNumber = 1;

      if (input.referenceImageDataUrl?.startsWith("data:image/")) {
        const uploaded = await uploadReferenceImageToStorage({
          supabase,
          userId: user.id,
          projectId: String(projectRow.id),
          dataUrl: input.referenceImageDataUrl,
        });
        if (uploaded) {
          await supabase
            .from("projects")
            .update({ reference_image_path: uploaded })
            .eq("id", String(projectRow.id));
          projectRow.reference_image_path = uploaded;
        }
      }
    }

    // Record an immutable snapshot in project_versions
    const val = validateBlueprint(input.blueprint);
    const latestHist = input.history[0] as
      | { prompt?: string; engine?: string }
      | undefined;

    await supabase.from("project_versions").insert({
      project_id: String(projectRow.id),
      user_id: user.id,
      version_number: nextVersionNumber,
      label:
        input.versionLabel ||
        `v${nextVersionNumber} · ${input.blueprint.metadata.overallWidthMm}×${input.blueprint.metadata.overallDepthMm}×${input.blueprint.metadata.overallHeightMm}mm`,
      prompt: input.versionPrompt ?? latestHist?.prompt ?? null,
      engine: input.versionEngine ?? latestHist?.engine ?? null,
      blueprint: input.blueprint,
      validation_errors: val.summary.errors,
      validation_warnings: val.summary.warnings,
    });

    const signedUrl = await createSignedReferenceImageUrl(
      supabase,
      projectRow.reference_image_path as string | null
    );

    const savedProject: SavedProject = {
      id: String(projectRow.id),
      localId: projectRow.local_id ? String(projectRow.local_id) : undefined,
      name: String(projectRow.name),
      createdAt: String(projectRow.created_at),
      updatedAt: String(projectRow.updated_at),
      blueprint: projectRow.blueprint as SavedProject["blueprint"],
      referenceImageDataUrl: signedUrl,
      referenceImagePath: projectRow.reference_image_path
        ? String(projectRow.reference_image_path)
        : undefined,
      scaleAnchor: (projectRow.scale_anchor as SavedProject["scaleAnchor"]) ?? undefined,
      history: Array.isArray(projectRow.history) ? projectRow.history : [],
      storageMode: "cloud",
      versionCount: nextVersionNumber,
    };

    return NextResponse.json({ project: savedProject });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save project" },
      { status: 500 }
    );
  }
}
