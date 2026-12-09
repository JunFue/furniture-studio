"use client";

import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  Sparkles,
  X,
} from "lucide-react";
import type { ValidationResult } from "@/types/furniture";

interface ValidationDrawerProps {
  open: boolean;
  onClose: () => void;
  validation: ValidationResult;
  onFocusPart: (partId: string) => void;
  onAutoRepair?: () => void;
  isRepairing?: boolean;
}

export default function ValidationDrawer({
  open,
  onClose,
  validation,
  onFocusPart,
  onAutoRepair,
  isRepairing,
}: ValidationDrawerProps) {
  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Deterministic Structural Validator
            </h3>
            <p className="font-mono text-[11px] text-[#78716C]">
              {validation.summary.groundedPartCount}/
              {validation.summary.totalPartCount} grounded ·{" "}
              {validation.summary.errors} errors ·{" "}
              {validation.summary.warnings} warnings
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {validation.issues.length === 0 ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-700" />
              <p className="mt-2 text-sm font-semibold text-emerald-950">
                All Structural Checks Passed
              </p>
              <p className="mt-1 text-xs text-emerald-800">
                Zero floating parts, zero geometry collisions above domain tolerance,
                and all spans are safely supported.
              </p>
            </div>
          ) : (
            validation.issues.map((issue) => {
              const style =
                issue.severity === "error"
                  ? {
                      border: "border-red-200 bg-red-50/90",
                      title: "text-red-950",
                      text: "text-red-800",
                      Icon: AlertCircle,
                      iconColor: "text-red-700",
                    }
                  : issue.severity === "warning"
                  ? {
                      border: "border-amber-200 bg-amber-50/90",
                      title: "text-amber-950",
                      text: "text-amber-900",
                      Icon: AlertTriangle,
                      iconColor: "text-[#B45309]",
                    }
                  : {
                      border: "border-stone-200 bg-white",
                      title: "text-[#1C1917]",
                      text: "text-[#57534E]",
                      Icon: Info,
                      iconColor: "text-[#57534E]",
                    };

              const Icon = style.Icon;
              return (
                <div
                  key={issue.id}
                  className={`rounded-xl border p-3.5 ${style.border}`}
                >
                  <div className="flex items-start gap-2.5">
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`}
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className={`text-xs font-semibold ${style.title}`}>
                        {issue.title}
                      </h4>
                      <p className={`mt-1 text-xs leading-relaxed ${style.text}`}>
                        {issue.message}
                      </p>
                      {issue.suggestion && (
                        <p className="mt-1.5 text-[11px] font-medium text-[#44403C]">
                          Fix: {issue.suggestion}
                        </p>
                      )}
                      {issue.partIds.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {issue.partIds.map((pid) => (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => {
                                onFocusPart(pid);
                                onClose();
                              }}
                              className="rounded border border-black/10 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-[#1C1917] hover:border-[#B45309]"
                            >
                              Focus: {pid}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {validation.summary.errors > 0 && onAutoRepair && (
          <div className="border-t border-[#E4DFD5] bg-white p-4">
            <button
              type="button"
              disabled={isRepairing}
              onClick={onAutoRepair}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#B45309] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#92400E] disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {isRepairing
                ? "Running Structural Auto-Repair…"
                : "Auto-Repair Geometry Errors"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
