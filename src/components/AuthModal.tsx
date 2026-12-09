"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Compass,
  Database,
  Loader2,
  LogOut,
  Mail,
  ShieldCheck,
  Sliders,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type { AuthUserSummary, QuotaStatus } from "@/types/account";
import { formatTokenCount } from "@/types/buildProgress";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  supabaseConfigured: boolean;
  authUser: AuthUserSummary | null;
  quota: QuotaStatus | null;
  localGuestProjectCount: number;
  onAuthSuccess: () => void;
  onSignOut: () => void;
  onOpenOnboarding: () => void;
  onMigrateLocalProjects?: () => void;
  isMigrating?: boolean;
}

type AuthTab = "signin" | "signup" | "magic";

export default function AuthModal({
  open,
  onClose,
  supabaseConfigured,
  authUser,
  quota,
  localGuestProjectCount,
  onAuthSuccess,
  onSignOut,
  onOpenOnboarding,
  onMigrateLocalProjects,
  isMigrating,
}: AuthModalProps) {
  const [tab, setTab] = useState<AuthTab>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setErrorMsg("Supabase environment variables are not configured.");
      return;
    }
    if (!email.trim()) {
      setErrorMsg("Please enter your email address.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const origin = window.location.origin;

      if (tab === "magic") {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
          },
        });
        if (error) throw error;
        setInfoMsg(
          `Magic link sent to ${email.trim()}. Open the link in your inbox to sign in.`
        );
        return;
      }

      if (password.length < 6) {
        setErrorMsg("Password must be at least 6 characters.");
        return;
      }

      if (tab === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${origin}/auth/callback`,
            data: {
              full_name: displayName.trim() || email.trim().split("@")[0],
            },
          },
        });
        if (error) throw error;
        if (data.session) {
          onAuthSuccess();
          onClose();
        } else {
          setInfoMsg(
            `Account created! Check ${email.trim()} to confirm your email address, then sign in.`
          );
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        onAuthSuccess();
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Authentication failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOAuth = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) throw error;
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Google sign-in failed."
      );
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1C1917] text-[#F59E0B]">
              <Compass className="h-4 w-4" />
            </div>
            <div>
              <h3
                id="auth-modal-title"
                className="text-sm font-semibold text-[#1C1917]"
              >
                {authUser
                  ? "Workshop Account & Cloud Sync"
                  : "Sign In to JoineryLab Cloud"}
              </h3>
              <p className="text-[11px] text-[#78716C]">
                {supabaseConfigured
                  ? "Supabase Auth · Cloud Projects & Version History"
                  : "Guest Local Mode · Connect Supabase for Cloud Sync"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account dialog"
            className="rounded-lg p-1 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* SIGNED-IN ACCOUNT PANEL */}
          {authUser ? (
            <>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1917] font-mono text-sm font-bold text-[#F59E0B]">
                    {(authUser.displayName || authUser.email || "U")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-[#1C1917]">
                        {authUser.displayName || "Woodworker"}
                      </p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <Cloud className="h-3 w-3" /> Synced
                      </span>
                    </div>
                    <p className="truncate font-mono text-[11px] text-[#57534E]">
                      {authUser.email}
                    </p>
                  </div>
                </div>
              </div>

              {quota && (
                <div className="rounded-xl border border-[#E4DFD5] bg-white p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1C1917]">
                      Daily Hosted AI Builds
                    </span>
                    <span className="font-mono font-semibold text-[#B45309]">
                      {quota.usedToday} / {quota.limitToday} used
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE4]">
                    <div
                      className="h-full rounded-full bg-[#B45309] transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          (quota.usedToday / Math.max(1, quota.limitToday)) *
                            100
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="font-mono text-[10px] text-[#78716C]">
                    {quota.remainingToday} builds remaining today ·{" "}
                    {formatTokenCount(quota.tokensUsedToday)} server tokens logged
                  </p>
                </div>
              )}

              {localGuestProjectCount > 0 && onMigrateLocalProjects && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5">
                  <p className="text-xs font-semibold text-[#92400E]">
                    {localGuestProjectCount} Local Browser Project
                    {localGuestProjectCount === 1 ? "" : "s"} Found
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#78350F]">
                    Import your guest projects &amp; reference images into your
                    Supabase cloud library.
                  </p>
                  <button
                    type="button"
                    disabled={isMigrating}
                    onClick={onMigrateLocalProjects}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#92400E] disabled:opacity-50"
                  >
                    {isMigrating ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Database className="h-3.5 w-3.5" />
                    )}
                    Migrate to Cloud
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOnboarding();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F4]"
                >
                  <Sliders className="h-3.5 w-3.5 text-[#B45309]" />
                  Workshop Profile
                </button>
                <button
                  id="sign-out-btn"
                  type="button"
                  onClick={() => {
                    onSignOut();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            </>
          ) : !supabaseConfigured ? (
            /* SUPABASE NOT YET CONFIGURED GUIDE */
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5">
                <div className="flex items-start gap-2.5">
                  <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#B45309]" />
                  <div>
                    <h4 className="text-xs font-semibold text-[#92400E]">
                      Supabase Cloud Sync Not Yet Connected
                    </h4>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#78350F]">
                      You can build, save version snapshots locally in this
                      browser, and customize your workshop tools right now. To
                      enable multi-device login, Postgres project storage, and
                      per-user quotas:
                    </p>
                  </div>
                </div>
              </div>

              <ol className="space-y-2 rounded-xl border border-[#E4DFD5] bg-white p-3.5 text-xs text-[#44403C]">
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAF8F4] border border-[#E4DFD5] font-mono text-[10px] font-bold text-[#1C1917]">
                    1
                  </span>
                  <span>
                    Run{" "}
                    <code className="rounded bg-[#FAF8F4] px-1 py-0.5 font-mono text-[10px] text-[#B45309]">
                      supabase/migrations/001_initial_schema.sql
                    </code>{" "}
                    in your Supabase SQL Editor.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAF8F4] border border-[#E4DFD5] font-mono text-[10px] font-bold text-[#1C1917]">
                    2
                  </span>
                  <span>
                    Add{" "}
                    <code className="rounded bg-[#FAF8F4] px-1 py-0.5 font-mono text-[10px] text-[#1C1917]">
                      NEXT_PUBLIC_SUPABASE_URL
                    </code>{" "}
                    and{" "}
                    <code className="rounded bg-[#FAF8F4] px-1 py-0.5 font-mono text-[10px] text-[#1C1917]">
                      NEXT_PUBLIC_SUPABASE_ANON_KEY
                    </code>{" "}
                    to <code className="font-mono text-[10px]">.env</code> and
                    restart Next.js.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#FAF8F4] border border-[#E4DFD5] font-mono text-[10px] font-bold text-[#1C1917]">
                    3
                  </span>
                  <span>
                    Sign in with Email, Magic Link, or Google — your local
                    projects migrate automatically.
                  </span>
                </li>
              </ol>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOnboarding();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-white px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#FAF8F4]"
                >
                  <Sliders className="h-3.5 w-3.5 text-[#B45309]" />
                  Workshop Preferences
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-[#1C1917] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#373330]"
                >
                  Continue as Guest
                </button>
              </div>
            </div>
          ) : (
            /* SUPABASE CONFIGURED — LIVE SIGN IN / SIGN UP / MAGIC LINK */
            <>
              <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#E4DFD5] bg-white p-1">
                {(
                  [
                    ["signin", "Sign In"],
                    ["signup", "Create Account"],
                    ["magic", "Magic Link"],
                  ] as Array<[AuthTab, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setTab(key);
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                      tab === key
                        ? "bg-[#1C1917] text-white"
                        : "text-[#57534E] hover:text-[#1C1917]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogleOAuth}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#E4DFD5] bg-white px-4 py-2 text-xs font-semibold text-[#1C1917] shadow-2xs transition hover:bg-[#FAF8F4] disabled:opacity-50"
              >
                <ShieldCheck className="h-4 w-4 text-[#B45309]" />
                Continue with Google
              </button>

              <div className="flex items-center gap-2 text-[10px] font-medium uppercase tracking-wider text-[#A8A29E]">
                <span className="h-px flex-1 bg-[#E4DFD5]" />
                or continue with email
                <span className="h-px flex-1 bg-[#E4DFD5]" />
              </div>

              <form onSubmit={handleEmailAuth} className="space-y-3">
                {tab === "signup" && (
                  <div>
                    <label
                      htmlFor="auth-display-name"
                      className="block text-[11px] font-medium text-[#44403C] mb-1"
                    >
                      Workshop / Display Name
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#78716C]" />
                      <input
                        id="auth-display-name"
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Alex's Woodshop"
                        className="w-full rounded-lg border border-[#E4DFD5] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-[11px] font-medium text-[#44403C] mb-1"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[#78716C]" />
                    <input
                      id="auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="maker@workshop.com"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-white py-1.5 pl-8 pr-3 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                    />
                  </div>
                </div>

                {tab !== "magic" && (
                  <div>
                    <label
                      htmlFor="auth-password"
                      className="block text-[11px] font-medium text-[#44403C] mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 6 characters"
                      className="w-full rounded-lg border border-[#E4DFD5] bg-white px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#B45309] focus:outline-none"
                    />
                  </div>
                )}

                {errorMsg && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                    {errorMsg}
                  </p>
                )}

                {infoMsg && (
                  <p className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700" />
                    <span>{infoMsg}</span>
                  </p>
                )}

                <button
                  id="auth-submit-btn"
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#B45309] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {tab === "magic"
                    ? "Send Magic Link"
                    : tab === "signup"
                    ? "Create Cloud Account"
                    : "Sign In & Sync Projects"}
                </button>
              </form>

              {localGuestProjectCount > 0 && (
                <p className="text-center text-[11px] text-[#78716C]">
                  Your {localGuestProjectCount} saved local project
                  {localGuestProjectCount === 1 ? "" : "s"} can be imported
                  right after sign-in.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
