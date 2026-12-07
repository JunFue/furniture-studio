"use client";

import React, { useRef, useState } from "react";
import { FolderOpen, Plus, Trash2, Upload, X } from "lucide-react";
import {
  formatDim,
  FurnitureBlueprintSchema,
  normalizeRawBlueprint,
  type FurnitureBlueprint,
  type SavedProject,
} from "@/types/furniture";

interface ProjectLibraryModalProps {
  open: boolean;
  onClose: () => void;
  projects: SavedProject[];
  activeProjectId: string | null;
  onSaveCurrentAs: (name: string) => void;
  onLoadProject: (project: SavedProject) => void;
  onDeleteProject: (id: string) => void;
  onImportBlueprint: (blueprint: FurnitureBlueprint) => void;
}

export default function ProjectLibraryModal({
  open,
  onClose,
  projects,
  activeProjectId,
  onSaveCurrentAs,
  onLoadProject,
  onDeleteProject,
  onImportBlueprint,
}: ProjectLibraryModalProps) {
  const [newName, setNewName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleImportFile = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportError(null);
    try {
      const text = await files[0].text();
      const raw = JSON.parse(text);
      const parsed = FurnitureBlueprintSchema.parse(normalizeRawBlueprint(raw));
      onImportBlueprint(parsed);
      onClose();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Invalid parametric blueprint JSON."
      );
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-xl rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4.5 w-4.5 text-[#B45309]" />
            <h3 className="text-sm font-semibold text-[#1C1917]">
              Saved Projects &amp; Blueprint JSON
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Save Current */}
          <div className="rounded-xl border border-[#E4DFD5] bg-white p-3.5">
            <label
              htmlFor="save-project-name-input"
              className="block text-xs font-semibold text-[#1C1917] mb-1.5"
            >
              Save Current Design to Browser Library
            </label>
            <div className="flex gap-2">
              <input
                id="save-project-name-input"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Project name (leave blank to use blueprint name)"
                className="flex-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs text-[#1C1917] focus:border-[#B45309] focus:bg-white focus:outline-none"
              />
              <button
                id="save-project-confirm-btn"
                type="button"
                onClick={() => {
                  onSaveCurrentAs(newName.trim());
                  setNewName("");
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#92400E]"
              >
                <Plus className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
          </div>

          {/* Import JSON */}
          <div className="flex items-center justify-between rounded-xl border border-[#E4DFD5] bg-white px-3.5 py-2.5">
            <div>
              <p className="text-xs font-semibold text-[#1C1917]">
                Import Blueprint JSON
              </p>
              <p className="text-[11px] text-[#78716C]">
                Load a previously exported `.blueprint.json` file
              </p>
            </div>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleImportFile(e.target.files)}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-3 py-1.5 text-xs font-medium text-[#1C1917] hover:bg-[#F0ECE3]"
            >
              <Upload className="h-3.5 w-3.5 text-[#B45309]" />
              Import JSON
            </button>
          </div>

          {importError && (
            <p className="text-xs font-medium text-red-700">{importError}</p>
          )}

          {/* Saved List */}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-2">
              LocalStorage Library ({projects.length})
            </p>
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {projects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#D6CFC2] bg-white p-5 text-center text-xs text-[#78716C]">
                  No saved projects yet. Save your active build above.
                </p>
              ) : (
                projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  return (
                    <div
                      key={proj.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border bg-white p-3 ${
                        isActive ? "border-[#B45309]" : "border-[#E4DFD5]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-[#1C1917]">
                          {proj.name}
                        </p>
                        <p className="mt-0.5 font-mono text-[10px] text-[#78716C]">
                          {formatDim(
                            proj.blueprint.metadata.overallWidthMm,
                            proj.blueprint.metadata.units
                          )}{" "}
                          ×{" "}
                          {formatDim(
                            proj.blueprint.metadata.overallDepthMm,
                            proj.blueprint.metadata.units
                          )}{" "}
                          ×{" "}
                          {formatDim(
                            proj.blueprint.metadata.overallHeightMm,
                            proj.blueprint.metadata.units
                          )}{" "}
                          · {proj.blueprint.parts.length} parts ·{" "}
                          {new Date(proj.updatedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadProject(proj);
                            onClose();
                          }}
                          className="rounded-lg bg-[#1C1917] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#373330]"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(proj.id)}
                          title="Delete saved project"
                          className="rounded-lg p-1.5 text-[#78716C] hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
