import { NextRequest, NextResponse } from "next/server";
import { createSignedReferenceImageUrl } from "@/lib/supabase/quota";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import type { SavedProject, SavedProjectVersionSummary } from "@/types/furniture";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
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

  const [{ data: row, error }, { data: versionRows }] = await Promise.all([
    supabase
      .from("projects")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("project_versions")
      .select("*")
      .eq("project_id", id)
      .eq("user_id", user.id)
      .order("version_number", { ascending: false }),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!row) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const signedUrl = await createSignedReferenceImageUrl(
    supabase,
    row.reference_image_path as string | null
  );

  const versions: SavedProjectVersionSummary[] = (versionRows ?? []).map((v) => ({
    id: String(v.id),
    versionNumber: Number(v.version_number) || 1,
    label: String(v.label || `v${v.version_number}`),
    prompt: v.prompt ? String(v.prompt) : undefined,
    engine: v.engine ? String(v.engine) : undefined,
    blueprint: v.blueprint,
    validationErrors: Number(v.validation_errors) || 0,
    validationWarnings: Number(v.validation_warnings) || 0,
    createdAt: String(v.created_at),
  }));

  const project: SavedProject = {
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
    versionCount: Number(row.version_count) || versions.length || 1,
    versions,
  };

  return NextResponse.json({ project, versions });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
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

  const { data: existing } = await supabase
    .from("projects")
    .select("reference_image_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing?.reference_image_path) {
    await supabase.storage
      .from("reference-images")
      .remove([String(existing.reference_image_path)])
      .catch(() => {});
  }

  const { error } = await supabase
    .from("projects")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
