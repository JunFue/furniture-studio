import type { SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  DEFAULT_USER_PROFILE,
  type QuotaStatus,
  type StockStandard,
  type UserProfile,
  type WorkshopToolId,
} from "@/types/account";
import type { TokenUsage } from "@/types/buildProgress";
import { UnitSchema } from "@/types/furniture";

export const GUEST_QUOTA_COOKIE = "jl_guest_ai_quota";

export function getDefaultGuestLimit(): number {
  const n = Number(process.env.GUEST_DAILY_AI_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 3;
}

export function getDefaultUserLimit(): number {
  const n = Number(process.env.USER_DAILY_AI_LIMIT);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 15;
}

function utcTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function utcTodayStartIso(): string {
  return `${utcTodayKey()}T00:00:00.000Z`;
}

export function parseGuestQuotaCookie(raw?: string): {
  dateKey: string;
  count: number;
} {
  const today = utcTodayKey();
  if (!raw) return { dateKey: today, count: 0 };
  const [dateKey, countStr] = raw.split(":");
  if (dateKey !== today) return { dateKey: today, count: 0 };
  const count = Number(countStr);
  return {
    dateKey: today,
    count: Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
  };
}

export function serializeGuestQuotaCookie(count: number): string {
  return `${utcTodayKey()}:${Math.max(0, Math.floor(count))}`;
}

export function mapProfileRow(
  row: Record<string, unknown> | null,
  email?: string,
  userId?: string
): UserProfile {
  if (!row) {
    return {
      ...DEFAULT_USER_PROFILE,
      id: userId,
      email,
      displayName: email ? email.split("@")[0] : "",
      dailyAiLimit: getDefaultUserLimit(),
    };
  }
  const parsedUnit = UnitSchema.safeParse(row.preferred_units);
  const units = parsedUnit.success ? parsedUnit.data : "mm";
  const stockStandard: StockStandard =
    row.stock_standard === "imperial" ? "imperial" : "metric";
  const kerf = Number(row.default_kerf_mm);
  const ownedTools = Array.isArray(row.owned_tools)
    ? (row.owned_tools.filter((t): t is WorkshopToolId => typeof t === "string") as WorkshopToolId[])
    : DEFAULT_USER_PROFILE.ownedTools;
  const limit = Number(row.daily_ai_limit);

  return {
    id: String(row.id ?? userId ?? ""),
    email,
    displayName: String(row.display_name ?? (email ? email.split("@")[0] : "")),
    preferredUnits: units,
    stockStandard,
    defaultKerfMm: Number.isFinite(kerf) && kerf >= 0 ? kerf : 3.2,
    ownedTools: ownedTools.length > 0 ? ownedTools : DEFAULT_USER_PROFILE.ownedTools,
    onboardingCompleted: Boolean(row.onboarding_completed),
    dailyAiLimit:
      Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : getDefaultUserLimit(),
  };
}

export async function getServerQuotaStatus(params: {
  supabase: SupabaseClient | null;
  req?: NextRequest;
  byokActive?: boolean;
}): Promise<{
  quota: QuotaStatus;
  user: { id: string; email: string; displayName: string } | null;
  profile: UserProfile | null;
}> {
  const supabaseConfigured = isSupabaseConfigured();
  const byokActive = Boolean(params.byokActive);

  if (params.supabase) {
    try {
      const {
        data: { user },
      } = await params.supabase.auth.getUser();

      if (user) {
        const [{ data: profileRow }, { data: usageRows }] = await Promise.all([
          params.supabase
            .from("profiles")
            .select("*")
            .eq("id", user.id)
            .maybeSingle(),
          params.supabase
            .from("usage_events")
            .select("total_tokens, api_calls")
            .eq("user_id", user.id)
            .gte("created_at", utcTodayStartIso()),
        ]);

        const profile = mapProfileRow(
          (profileRow as Record<string, unknown> | null) ?? null,
          user.email ?? "",
          user.id
        );
        const rows = (usageRows ?? []) as Array<{
          total_tokens?: number;
          api_calls?: number;
        }>;
        const usedToday = rows.length;
        const tokensUsedToday = rows.reduce(
          (sum, r) => sum + (Number(r.total_tokens) || 0),
          0
        );
        const limitToday = profile.dailyAiLimit;
        const remainingToday = Math.max(0, limitToday - usedToday);

        return {
          user: {
            id: user.id,
            email: user.email ?? "",
            displayName: profile.displayName || (user.email ?? "").split("@")[0],
          },
          profile,
          quota: {
            authenticated: true,
            supabaseConfigured,
            usedToday,
            limitToday,
            remainingToday,
            tokensUsedToday,
            byokActive,
            isGuestLimitReached: false,
            isUserLimitReached: !byokActive && usedToday >= limitToday,
          },
        };
      }
    } catch {
      // Fall through cleanly to guest quota status on transient auth/network errors
    }
  }

  const guestCookieRaw = params.req?.cookies.get(GUEST_QUOTA_COOKIE)?.value;
  const guestState = parseGuestQuotaCookie(guestCookieRaw);
  const guestLimit = getDefaultGuestLimit();
  const remainingToday = Math.max(0, guestLimit - guestState.count);

  return {
    user: null,
    profile: null,
    quota: {
      authenticated: false,
      supabaseConfigured,
      usedToday: guestState.count,
      limitToday: guestLimit,
      remainingToday,
      tokensUsedToday: 0,
      byokActive,
      isGuestLimitReached:
        supabaseConfigured && !byokActive && guestState.count >= guestLimit,
      isUserLimitReached: false,
    },
  };
}

export async function recordCloudUsageEvent(params: {
  supabase: SupabaseClient;
  userId: string;
  projectId?: string;
  model: string;
  mode: string;
  usage: TokenUsage;
}): Promise<void> {
  const { supabase, userId, projectId, model, mode, usage } = params;
  const isUuid =
    typeof projectId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      projectId
    );
  await supabase.from("usage_events").insert({
    user_id: userId,
    project_id: isUuid ? projectId : null,
    model,
    mode,
    prompt_tokens: usage.promptTokens,
    thoughts_tokens: usage.thoughtsTokens,
    output_tokens: usage.outputTokens,
    cached_tokens: usage.cachedTokens,
    total_tokens: usage.totalTokens,
    api_calls: Math.max(1, usage.apiCalls),
    estimated_cost_usd: usage.estimatedCostUsd ?? 0,
  });
}

/**
 * Uploads a data URL reference image to the private `reference-images` bucket
 * under `{userId}/{projectId}.jpg` and returns its storage path.
 */
export async function uploadReferenceImageToStorage(params: {
  supabase: SupabaseClient;
  userId: string;
  projectId: string;
  dataUrl: string;
}): Promise<string | null> {
  const match = params.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;

  const mimeType = match[1];
  const ext =
    mimeType === "image/png"
      ? "png"
      : mimeType === "image/webp"
      ? "webp"
      : "jpg";
  const path = `${params.userId}/${params.projectId}.${ext}`;
  const buffer = Buffer.from(match[2], "base64");

  const { error } = await params.supabase.storage
    .from("reference-images")
    .upload(path, buffer, {
      contentType: mimeType,
      upsert: true,
    });

  if (error) return null;
  return path;
}

export async function createSignedReferenceImageUrl(
  supabase: SupabaseClient,
  path: string | null | undefined
): Promise<string | undefined> {
  if (!path) return undefined;
  const { data } = await supabase.storage
    .from("reference-images")
    .createSignedUrl(path, 3600);
  return data?.signedUrl;
}
