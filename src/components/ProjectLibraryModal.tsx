"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cloud,
  Database,
  FolderOpen,
  HardDrive,
  History,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  formatDim,
  FurnitureBlueprintSchema,
  normalizeRawBlueprint,
  type FurnitureBlueprint,
  type SavedProject,
  type SavedProjectVersionSummary,
} from "@/types/furniture";

interface ProjectLibraryModalProps {
  open: boolean;
  onClose: () => void;
  projects: SavedProject[];
  activeProjectId: string | null;
  isCloudMode: boolean;
  localGuestProjectCount: number;
  isMigrating?: boolean;
  onMigrateLocalProjects?: () => void;
  onOpenAuth?: () => void;
  onSaveCurrentAs: (name: string) => void;
  onLoadProject: (project: SavedProject) => void;
  onLoadProjectVersions: (projectId: string) => Promise<SavedProjectVersionSummary[]>;
  onRestoreVersion: (
    project: SavedProject,
    version: SavedProjectVersionSummary
  ) => void;
  onDeleteProject: (id: string) => void;
  onImportBlueprint: (blueprint: FurnitureBlueprint) => void;
}

export default function ProjectLibraryModal({
  open,
  onClose,
  projects,
  activeProjectId,
  isCloudMode,
  localGuestProjectCount,
  isMigrating,
  onMigrateLocalProjects,
  onOpenAuth,
  onSaveCurrentAs,
  onLoadProject,
  onLoadProjectVersions,
  onRestoreVersion,
  onDeleteProject,
  onImportBlueprint,
}: ProjectLibraryModalProps) {
  const [newName, setNewName] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(
    null
  );
  const [versionsByProject, setVersionsByProject] = useState<
    Record<string, SavedProjectVersionSummary[]>
  >({});
  const [loadingVersionsId, setLoadingVersionsId] = useState<string | null>(
    null
  );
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

  const handleToggleVersions = async (proj: SavedProject) => {
    if (expandedProjectId === proj.id) {
      setExpandedProjectId(null);
      return;
    }
    setExpandedProjectId(proj.id);
    setLoadingVersionsId(proj.id);
    try {
      const loaded = await onLoadProjectVersions(proj.id);
      setVersionsByProject((prev) => ({ ...prev, [proj.id]: loaded }));
    } catch {
      setVersionsByProject((prev) => ({
        ...prev,
        [proj.id]: proj.versions ?? [],
      }));
    } finally {
      setLoadingVersionsId(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[#E4DFD5] bg-[#FAF8F4] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E4DFD5] bg-white px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="h-4.5 w-4.5 text-[#B45309]" />
            <div>
              <div className="flex items-center gap-2">
                <h3
                  id="library-modal-title"
                  className="text-sm font-semibold text-[#1C1917]"
                >
                  Saved Projects &amp; Version History
                </h3>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    isCloudMode
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-[#FAF8F4] text-[#57534E] border border-[#E4DFD5]"
                  }`}
                >
                  {isCloudMode ? (
                    <>
                      <Cloud className="h-3 w-3" /> Supabase Cloud
                    </>
                  ) : (
                    <>
                      <HardDrive className="h-3 w-3" /> Browser Local
                    </>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-[#78716C]">
                Every save creates an immutable version snapshot you can restore anytime
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library dialog"
            className="rounded-lg p-1 text-[#57534E] hover:bg-[#F5F2EB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Cloud Sync / Guest Migration Banner */}
          {isCloudMode && localGuestProjectCount > 0 && onMigrateLocalProjects && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-[#92400E]">
                  {localGuestProjectCount} Guest Local Project
                  {localGuestProjectCount === 1 ? "" : "s"} Ready to Migrate
                </p>
                <p className="text-[11px] text-[#78350F]">
                  Copy browser-saved designs into your cloud Postgres database.
                </p>
              </div>
              <button
                id="migrate-local-projects-btn"
                type="button"
                disabled={isMigrating}
                onClick={onMigrateLocalProjects}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B45309] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#92400E] disabled:opacity-50"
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

          {!isCloudMode && onOpenAuth && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4DFD5] bg-white px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-xs text-[#44403C]">
                <Cloud className="h-4 w-4 text-[#B45309]" />
                <span>
                  Saving to this browser only. Sign in to sync projects &amp;
                  version history across devices.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="rounded-lg border border-[#B45309]/40 bg-[#FEF3C7]/60 px-2.5 py-1 text-[11px] font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
              >
                Sign In / Cloud Setup
              </button>
            </div>
          )}

          {/* Save Current */}
          <div className="rounded-xl border border-[#E4DFD5] bg-white p-3.5">
            <label
              htmlFor="save-project-name-input"
              className="block text-xs font-semibold text-[#1C1917] mb-1.5"
            >
              {isCloudMode
                ? "Save New Snapshot to Supabase Cloud"
                : "Save New Snapshot to Browser Library"}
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
                Save Snapshot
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
              {isCloudMode ? "Cloud Library" : "LocalStorage Library"} (
              {projects.length})
            </p>
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {projects.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#D6CFC2] bg-white p-5 text-center text-xs text-[#78716C]">
                  No saved projects yet. Save your active build above.
                </p>
              ) : (
                projects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const isExpanded = expandedProjectId === proj.id;
                  const versionList =
                    versionsByProject[proj.id] ?? proj.versions ?? [];

                  return (
                    <div
                      key={proj.id}
                      className={`rounded-xl border bg-white overflow-hidden ${
                        isActive ? "border-[#B45309]" : "border-[#E4DFD5]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 p-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <p className="truncate text-xs font-semibold text-[#1C1917]">
                              {proj.name}
                            </p>
                            <span className="shrink-0 rounded bg-[#FAF8F4] border border-[#E4DFD5] px-1.5 py-0.5 font-mono text-[10px] text-[#57534E]">
                              v{proj.versionCount ?? 1}
                            </span>
                          </div>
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
                            onClick={() => handleToggleVersions(proj)}
                            title="Inspect version history"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[11px] font-medium text-[#44403C] hover:bg-[#F0ECE3]"
                          >
                            <History className="h-3 w-3 text-[#B45309]" />
                            <span>Versions</span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </button>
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

                      {/* Expandable Version History Snapshots */}
                      {isExpanded && (
                        <div className="border-t border-[#EFECE4] bg-[#FCFBF8] px-3 py-2.5 space-y-1.5">
                          {loadingVersionsId === proj.id ? (
                            <div className="flex items-center gap-2 py-2 text-[11px] text-[#78716C]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#B45309]" />
                              Loading version snapshots…
                            </div>
                          ) : versionList.length === 0 ? (
                            <p className="text-[11px] text-[#78716C]">
                              No historical snapshots recorded yet. Save again
                              after an edit to capture v2.
                            </p>
                          ) : (
                            versionList.map((ver) => (
                              <div
                                key={ver.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#E4DFD5] bg-white px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono font-semibold text-[#B45309]">
                                      v{ver.versionNumber}
                                    </span>
                                    <span className="truncate font-medium text-[#1C1917]">
                                      {ver.label}
                                    </span>
                                    {ver.validationErrors === 0 && (
                                      <CheckCircle2 className="h-3 w-3 shrink-0 text-[#15803D]" />
                                    )}
                                  </div>
                                  <p className="truncate font-mono text-[10px] text-[#78716C]">
                                    {new Date(ver.createdAt).toLocaleString()}
                                    {ver.prompt ? ` · "${ver.prompt}"` : ""}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onRestoreVersion(proj, ver);
                                    onClose();
                                  }}
                                  className="inline-flex shrink-0 items-center gap-1 rounded border border-[#E4DFD5] bg-[#FAF8F4] px-2 py-1 text-[10px] font-semibold text-[#1C1917] hover:border-[#B45309] hover:bg-[#FEF3C7]/40"
                                >
                                  <RotateCcw className="h-2.5 w-2.5 text-[#B45309]" />
                                  Restore
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      )}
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
