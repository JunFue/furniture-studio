import { validateBlueprint } from "@/lib/validator";
import {
  DEFAULT_USER_PROFILE,
  type UserProfile,
} from "@/types/account";
import type {
  DailyTokenUsageRecord,
  TokenUsage,
} from "@/types/buildProgress";
import type {
  SavedProject,
  SavedProjectVersionSummary,
} from "@/types/furniture";

export interface ProjectRepository {
  readonly mode: "local" | "cloud";
  listProjects(): Promise<SavedProject[]>;
  getProject(id: string): Promise<SavedProject | null>;
  saveProject(
    project: SavedProject,
    versionMeta?: { label?: string; prompt?: string; engine?: string }
  ): Promise<SavedProject>;
  deleteProject(id: string): Promise<void>;
}

const PROJECTS_KEY = "joinerylab:projects:v1";
const SETTINGS_KEY = "joinerylab:settings:v1";
const USAGE_KEY = "joinerylab:usage:v1";
const PROFILE_KEY = "joinerylab:profile:v1";

export interface StudioUserSettings {
  customGeminiApiKey: string;
  preferLocalEngine: boolean;
}

class LocalStorageProjectRepository implements ProjectRepository {
  readonly mode = "local" as const;

  private readAll(): SavedProject[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(PROJECTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed)
        ? (parsed as SavedProject[]).map((p) => ({
            ...p,
            storageMode: "local",
            versionCount: p.versionCount ?? p.versions?.length ?? 1,
          }))
        : [];
    } catch {
      return [];
    }
  }

  private writeAll(projects: SavedProject[]): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    } catch (err) {
      // Fallback: strip bulky reference images and older snapshots if quota is tight
      const trimmed = projects.map((p) => ({
        ...p,
        referenceImageDataUrl: undefined,
        versions: (p.versions ?? []).slice(0, 5),
      }));
      try {
        window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(trimmed));
      } catch {
        throw err;
      }
    }
  }

  async listProjects(): Promise<SavedProject[]> {
    return this.readAll().sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  async getProject(id: string): Promise<SavedProject | null> {
    const all = this.readAll();
    return all.find((p) => p.id === id) ?? null;
  }

  async saveProject(
    project: SavedProject,
    versionMeta?: { label?: string; prompt?: string; engine?: string }
  ): Promise<SavedProject> {
    const all = this.readAll();
    const idx = all.findIndex((p) => p.id === project.id);
    const existing = idx >= 0 ? all[idx] : undefined;
    const now = new Date().toISOString();

    const prevVersions = existing?.versions ?? project.versions ?? [];
    const nextVersionNumber =
      prevVersions.length > 0
        ? Math.max(...prevVersions.map((v) => v.versionNumber)) + 1
        : 1;

    const val = validateBlueprint(project.blueprint);
    const latestHist = project.history[0];

    const newSnapshot: SavedProjectVersionSummary = {
      id: `ver-${Date.now()}-${nextVersionNumber}`,
      versionNumber: nextVersionNumber,
      label:
        versionMeta?.label ||
        `v${nextVersionNumber} · ${project.blueprint.metadata.overallWidthMm}×${project.blueprint.metadata.overallDepthMm}×${project.blueprint.metadata.overallHeightMm}mm`,
      prompt: versionMeta?.prompt ?? latestHist?.prompt,
      engine: versionMeta?.engine ?? latestHist?.engine,
      blueprint: structuredClone(project.blueprint),
      validationErrors: val.summary.errors,
      validationWarnings: val.summary.warnings,
      createdAt: now,
    };

    const versions = [newSnapshot, ...prevVersions].slice(0, 20);

    const updated: SavedProject = {
      ...project,
      createdAt: existing?.createdAt ?? project.createdAt ?? now,
      updatedAt: now,
      storageMode: "local",
      versionCount: nextVersionNumber,
      versions,
    };

    if (idx >= 0) {
      all[idx] = updated;
    } else {
      all.unshift(updated);
    }
    this.writeAll(all);
    return updated;
  }

  async deleteProject(id: string): Promise<void> {
    const all = this.readAll().filter((p) => p.id !== id);
    this.writeAll(all);
  }

  clearAll(): void {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(PROJECTS_KEY);
  }
}

class CloudProjectRepository implements ProjectRepository {
  readonly mode = "cloud" as const;

  async listProjects(): Promise<SavedProject[]> {
    const res = await fetch("/api/projects", { method: "GET" });
    if (!res.ok) {
      throw new Error("Could not fetch cloud projects.");
    }
    const data = (await res.json()) as { projects?: SavedProject[] };
    return data.projects ?? [];
  }

  async getProject(id: string): Promise<SavedProject | null> {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "GET",
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error("Could not load cloud project versions.");
    }
    const data = (await res.json()) as { project: SavedProject };
    return data.project;
  }

  async saveProject(
    project: SavedProject,
    versionMeta?: { label?: string; prompt?: string; engine?: string }
  ): Promise<SavedProject> {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: project.id,
        localId: project.localId,
        name: project.name,
        blueprint: project.blueprint,
        referenceImageDataUrl: project.referenceImageDataUrl,
        referenceImagePath: project.referenceImagePath,
        scaleAnchor: project.scaleAnchor,
        history: project.history,
        versionLabel: versionMeta?.label,
        versionPrompt: versionMeta?.prompt,
        versionEngine: versionMeta?.engine,
      }),
    });
    const data = (await res.json()) as {
      project?: SavedProject;
      error?: string;
    };
    if (!res.ok || !data.project) {
      throw new Error(data.error || "Failed to save project to cloud.");
    }
    return data.project;
  }

  async deleteProject(id: string): Promise<void> {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      throw new Error("Failed to delete cloud project.");
    }
  }
}

const localRepository = new LocalStorageProjectRepository();
const cloudRepository = new CloudProjectRepository();

export function getLocalProjectRepository(): LocalStorageProjectRepository {
  return localRepository;
}

export function getProjectRepository(useCloud = false): ProjectRepository {
  return useCloud ? cloudRepository : localRepository;
}

export async function migrateLocalProjectsToCloud(
  projects: SavedProject[]
): Promise<{ migratedCount: number; skippedCount: number }> {
  if (projects.length === 0) return { migratedCount: 0, skippedCount: 0 };
  const res = await fetch("/api/projects/migrate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ projects }),
  });
  const data = (await res.json()) as {
    migratedCount?: number;
    skippedCount?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || "Failed to migrate local projects to cloud.");
  }
  return {
    migratedCount: data.migratedCount ?? 0,
    skippedCount: data.skippedCount ?? 0,
  };
}

export function loadStudioSettings(): StudioUserSettings {
  if (typeof window === "undefined") {
    return { customGeminiApiKey: "", preferLocalEngine: false };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { customGeminiApiKey: "", preferLocalEngine: false };
    const parsed = JSON.parse(raw) as Partial<StudioUserSettings>;
    return {
      customGeminiApiKey:
        typeof parsed.customGeminiApiKey === "string"
          ? parsed.customGeminiApiKey
          : "",
      preferLocalEngine: Boolean(parsed.preferLocalEngine),
    };
  } catch {
    return { customGeminiApiKey: "", preferLocalEngine: false };
  }
}

export function saveStudioSettings(settings: StudioUserSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadLocalUserProfile(): UserProfile {
  if (typeof window === "undefined") return { ...DEFAULT_USER_PROFILE };
  try {
    const raw = window.localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_USER_PROFILE };
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      ...DEFAULT_USER_PROFILE,
      ...parsed,
      ownedTools:
        Array.isArray(parsed.ownedTools) && parsed.ownedTools.length > 0
          ? parsed.ownedTools
          : DEFAULT_USER_PROFILE.ownedTools,
    };
  } catch {
    return { ...DEFAULT_USER_PROFILE };
  }
}

export function saveLocalUserProfile(profile: UserProfile): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function emptyDailyUsage(dateKey = todayDateKey()): DailyTokenUsageRecord {
  return {
    dateKey,
    promptTokens: 0,
    thoughtsTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    apiCalls: 0,
  };
}

export function loadDailyTokenUsage(): DailyTokenUsageRecord {
  const today = todayDateKey();
  if (typeof window === "undefined") return emptyDailyUsage(today);
  try {
    const raw = window.localStorage.getItem(USAGE_KEY);
    if (!raw) return emptyDailyUsage(today);
    const parsed = JSON.parse(raw) as Partial<DailyTokenUsageRecord>;
    if (parsed.dateKey !== today) {
      const fresh = emptyDailyUsage(today);
      window.localStorage.setItem(USAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return {
      dateKey: today,
      promptTokens: Number(parsed.promptTokens) || 0,
      thoughtsTokens: Number(parsed.thoughtsTokens) || 0,
      outputTokens: Number(parsed.outputTokens) || 0,
      cachedTokens: Number(parsed.cachedTokens) || 0,
      totalTokens: Number(parsed.totalTokens) || 0,
      apiCalls: Number(parsed.apiCalls) || 0,
      quotaExhaustedAt:
        typeof parsed.quotaExhaustedAt === "string"
          ? parsed.quotaExhaustedAt
          : undefined,
      quotaMessage:
        typeof parsed.quotaMessage === "string"
          ? parsed.quotaMessage
          : undefined,
    };
  } catch {
    return emptyDailyUsage(today);
  }
}

export function recordDailyTokenUsage(usage: TokenUsage): DailyTokenUsageRecord {
  const current = loadDailyTokenUsage();
  const next: DailyTokenUsageRecord = {
    dateKey: current.dateKey,
    promptTokens: current.promptTokens + usage.promptTokens,
    thoughtsTokens: current.thoughtsTokens + usage.thoughtsTokens,
    outputTokens: current.outputTokens + usage.outputTokens,
    cachedTokens: current.cachedTokens + usage.cachedTokens,
    totalTokens: current.totalTokens + usage.totalTokens,
    apiCalls: current.apiCalls + Math.max(1, usage.apiCalls),
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function markDailyQuotaExhausted(message: string): DailyTokenUsageRecord {
  const current = loadDailyTokenUsage();
  const next: DailyTokenUsageRecord = {
    ...current,
    quotaExhaustedAt: new Date().toISOString(),
    quotaMessage: message,
  };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(next));
  }
  return next;
}

export function resetDailyTokenUsage(): DailyTokenUsageRecord {
  const fresh = emptyDailyUsage();
  if (typeof window !== "undefined") {
    window.localStorage.setItem(USAGE_KEY, JSON.stringify(fresh));
  }
  return fresh;
}
