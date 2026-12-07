"use client";

import React, { useRef, useState } from "react";
import { GripHorizontal, Maximize2, Minimize2, X } from "lucide-react";
import type { ScaleAnchor } from "@/types/furniture";

interface ReferencePiPProps {
  imageDataUrl: string;
  fileName?: string;
  scaleAnchor?: ScaleAnchor;
  inferredScaleNote?: string;
  onClear?: () => void;
}

export default function ReferencePiP({
  imageDataUrl,
  fileName,
  scaleAnchor,
  inferredScaleNote,
  onClear,
}: ReferencePiPProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [size, setSize] = useState<"sm" | "md" | "lg">("md");
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const widthClass =
    size === "sm" ? "w-40" : size === "lg" ? "w-72" : "w-52";

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: Math.min(40, Math.max(-500, dragRef.current.origX + dx)),
      y: Math.max(-20, Math.min(360, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const anchorLabel = (() => {
    if (!scaleAnchor) return null;
    const parts: string[] = [];
    if (scaleAnchor.widthMm) parts.push(`W:${scaleAnchor.widthMm}`);
    if (scaleAnchor.depthMm) parts.push(`D:${scaleAnchor.depthMm}`);
    if (scaleAnchor.heightMm) parts.push(`H:${scaleAnchor.heightMm}`);
    return parts.length > 0 ? `${parts.join(" · ")} mm` : null;
  })();

  return (
    <div
      id="reference-pip-overlay"
      style={{ transform: `translate(${offset.x}px, ${offset.y}px)` }}
      className={`no-print absolute right-3 top-3 z-20 rounded-xl border border-[#E4DFD5] bg-white/95 shadow-lg backdrop-blur-sm transition-shadow ${
        collapsed ? "w-44" : widthClass
      }`}
    >
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="flex cursor-grab active:cursor-grabbing items-center justify-between gap-2 border-b border-[#E4DFD5] px-2.5 py-1.5 select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-[#78716C]" />
          <span className="truncate text-[11px] font-semibold text-[#1C1917]">
            Reference PiP
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          {!collapsed && (
            <button
              type="button"
              onClick={() =>
                setSize((s) => (s === "sm" ? "md" : s === "md" ? "lg" : "sm"))
              }
              title="Cycle thumbnail size"
              className="rounded px-1 py-0.5 font-mono text-[10px] font-medium text-[#57534E] hover:bg-[#F5F2EB]"
            >
              {size.toUpperCase()}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? "Expand thumbnail" : "Collapse thumbnail"}
            className="rounded p-0.5 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            {collapsed ? (
              <Maximize2 className="h-3 w-3" />
            ) : (
              <Minimize2 className="h-3 w-3" />
            )}
          </button>
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              title="Remove reference overlay"
              className="rounded p-0.5 text-[#57534E] hover:bg-red-50 hover:text-red-700"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="p-2">
          <div className="relative overflow-hidden rounded-lg border border-[#E4DFD5] bg-[#FAF8F4]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageDataUrl}
              alt={fileName || "Uploaded furniture reference"}
              className="max-h-48 w-full object-contain"
            />
          </div>
          {anchorLabel ? (
            <div className="mt-1.5 rounded bg-[#FEF3C7] px-2 py-0.5 font-mono text-[10px] font-medium text-[#92400E]">
              Anchor: {anchorLabel}
            </div>
          ) : inferredScaleNote ? (
            <p className="mt-1.5 line-clamp-2 text-[10px] leading-tight text-[#57534E]">
              {inferredScaleNote}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
