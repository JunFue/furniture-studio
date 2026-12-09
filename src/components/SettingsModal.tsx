"use client";

import React, { useState } from "react";
import { Cloud, KeyRound, Settings, Sliders, X } from "lucide-react";
import type { StudioUserSettings } from "@/lib/storage";
import type { QuotaStatus, UserProfile } from "@/types/account";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: StudioUserSettings;
  serverGeminiConfigured: boolean;
  supabaseConfigured: boolean;
  geminiModel: string;
  userProfile: UserProfile;
  quota: QuotaStatus | null;
  onSave: (next: StudioUserSettings) => void;
  onOpenOnboarding: () => void;
}

export default function SettingsModal({
  open,
  onClose,
  settings,
  serverGeminiConfigured,
  supabaseConfigured,
  geminiModel,
  userProfile,
  quota,
  onSave,
  onOpenOnboarding,
}: SettingsModalProps) {
  const [apiKey, setApiKey] = useState(settings.customGeminiApiKey);
  const [preferLocal, setPreferLocal] = useState(settings.preferLocalEngine);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Settings className="h-4.5 w-4.5 text-[#B45309]" />
            <h3
              id="settings-modal-title"
              className="text-sm font-semibold text-[#1C1917]"
            >
              AI, Cloud &amp; Workshop Settings
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings dialog"
            className="rounded-lg p-1 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {/* Server & Cloud Status */}
          <div className="rounded-xl border border-[#E4DFD5] bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1C1917]">
                Server GEMINI_API_KEY
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  serverGeminiConfigured
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : "bg-[#FEF3C7] text-[#92400E]"
                }`}
              >
                {serverGeminiConfigured ? "Configured" : "Not Set"}
              </span>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-semibold text-[#1C1917]">
                <Cloud className="h-3.5 w-3.5 text-[#B45309]" />
                Supabase Auth &amp; DB
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                  supabaseConfigured
                    ? "bg-[#DCFCE7] text-[#15803D]"
                    : "bg-[#FAF8F4] text-[#57534E] border border-[#E4DFD5]"
                }`}
              >
                {supabaseConfigured ? "Connected" : "Local Guest Mode"}
              </span>
            </div>

            <p className="text-[11px] text-[#78716C]">
              Active model: <code className="font-mono">{geminiModel}</code>
              {quota && (
                <>
                  {" "}
                  · Daily hosted builds:{" "}
                  <code className="font-mono">
                    {quota.usedToday}/{quota.limitToday}
                  </code>
                </>
              )}
              . Configure <code className="font-mono">.env</code> /{" "}
              <code className="font-mono">.env.local</code> or supply your own
              key below.
            </p>
          </div>

          {/* Workshop Profile Summary */}
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E4DFD5] bg-white p-3.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1C1917]">
                Workshop Profile
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[#78716C]">
                {userProfile.stockStandard} ({userProfile.preferredUnits}) ·{" "}
                {userProfile.defaultKerfMm}mm kerf ·{" "}
                {userProfile.ownedTools.length} tools
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenOnboarding();
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2.5 py-1.5 text-[11px] font-semibold text-[#1C1917] hover:bg-[#F0ECE3]"
            >
              <Sliders className="h-3 w-3 text-[#B45309]" />
              Edit Shop
            </button>
          </div>

          {/* BYOK Gemini Key */}
          <div className="rounded-xl border border-[#E4DFD5] bg-white p-3.5 space-y-2">
            <label
              htmlFor="custom-gemini-key-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-[#1C1917]"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#B45309]" />
              Optional BYOK Gemini API Key
            </label>
            <input
              id="custom-gemini-key-input"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIza..."
              className="w-full rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 font-mono text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-[#E4DFD5] bg-white p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferLocal}
              onChange={(e) => setPreferLocal(e.target.checked)}
              className="h-4 w-4 accent-[#B45309]"
            />
            <div>
              <span className="block text-xs font-semibold text-[#1C1917]">
                Force Local Parametric Engine
              </span>
              <span className="block text-[11px] text-[#78716C]">
                Generate &amp; refine deterministically offline without calling
                Gemini API
              </span>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#E4DFD5] bg-white px-3.5 py-1.5 text-xs font-medium text-[#44403C] hover:bg-[#FAF8F4]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({
                  customGeminiApiKey: apiKey.trim(),
                  preferLocalEngine: preferLocal,
                });
                onClose();
              }}
              className="rounded-lg bg-[#B45309] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#92400E]"
            >
              Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
