import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { getServerQuotaStatus, mapProfileRow } from "@/lib/supabase/quota";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  DEFAULT_USER_PROFILE,
  StockStandardSchema,
  WorkshopToolIdSchema,
} from "@/types/account";
import { UnitSchema } from "@/types/furniture";

const UpdateProfileSchema = z.object({
  displayName: z.string().max(80).optional(),
  preferredUnits: UnitSchema.optional(),
  stockStandard: StockStandardSchema.optional(),
  defaultKerfMm: z.number().min(0).max(12).optional(),
  ownedTools: z.array(WorkshopToolIdSchema).min(1).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const supabase = await getSupabaseServerClient();
  const byokActive = Boolean(req.headers.get("x-gemini-api-key")?.trim());
  const { user, profile, quota } = await getServerQuotaStatus({
    supabase,
    req,
    byokActive,
  });

  return NextResponse.json({
    supabaseConfigured: isSupabaseConfigured(),
    authenticated: Boolean(user),
    user,
    profile: profile ?? DEFAULT_USER_PROFILE,
    quota,
  });
}

export async function PUT(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid profile payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const supabase = await getSupabaseServerClient();
    if (!supabase) {
      return NextResponse.json({
        synced: false,
        profile: {
          ...DEFAULT_USER_PROFILE,
          ...parsed.data,
        },
      });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json(
        { error: "Authentication required to sync profile to cloud." },
        { status: 401 }
      );
    }

    const updatePayload: Record<string, unknown> = {
      id: user.id,
      updated_at: new Date().toISOString(),
    };
    if (parsed.data.displayName !== undefined) {
      updatePayload.display_name = parsed.data.displayName.trim();
    }
    if (parsed.data.preferredUnits !== undefined) {
      updatePayload.preferred_units = parsed.data.preferredUnits;
    }
    if (parsed.data.stockStandard !== undefined) {
      updatePayload.stock_standard = parsed.data.stockStandard;
    }
    if (parsed.data.defaultKerfMm !== undefined) {
      updatePayload.default_kerf_mm = parsed.data.defaultKerfMm;
    }
    if (parsed.data.ownedTools !== undefined) {
      updatePayload.owned_tools = parsed.data.ownedTools;
    }
    if (parsed.data.onboardingCompleted !== undefined) {
      updatePayload.onboarding_completed = parsed.data.onboardingCompleted;
    }

    const { data, error } = await supabase
      .from("profiles")
      .upsert(updatePayload, { onConflict: "id" })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: `Failed to save profile: ${error.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      synced: true,
      profile: mapProfileRow(
        data as Record<string, unknown>,
        user.email ?? "",
        user.id
      ),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update profile" },
      { status: 500 }
    );
  }
}
