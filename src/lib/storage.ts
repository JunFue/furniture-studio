import type {
  DailyTokenUsageRecord,
  TokenUsage,
} from "@/types/buildProgress";
import type { SavedProject } from "@/types/furniture";

export interface ProjectRepository {
  listProjects(): Promise<SavedProject[]>;
  getProject(id: string): Promise<SavedProject | null>;
  saveProject(project: SavedProject): Promise<SavedProject>;
  deleteProject(id: string): Promise<void>;
}

const PROJECTS_KEY = "joinerylab:projects:v1";
const SETTINGS_KEY = "joinerylab:settings:v1";
const USAGE_KEY = "joinerylab:usage:v1";

export interface StudioUserSettings {
  customGeminiApiKey: string;
  preferLocalEngine: boolean;
}

class LocalStorageProjectRepository implements ProjectRepository {
  private readAll(): SavedProject[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(PROJECTS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedProject[]) : [];
    } catch {
      return [];
    }
  }

  private writeAll(projects: SavedProject[]): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
    } catch (err) {
      // Fallback: strip bulky reference image dataUrl if localStorage quota is tight
      const trimmed = projects.map((p) => ({
        ...p,
        referenceImageDataUrl: undefined,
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

  async saveProject(project: SavedProject): Promise<SavedProject> {
    const all = this.readAll();
    const idx = all.findIndex((p) => p.id === project.id);
    const updated: SavedProject = {
      ...project,
      updatedAt: new Date().toISOString(),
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
}

const repositoryInstance: ProjectRepository = new LocalStorageProjectRepository();

export function getProjectRepository(): ProjectRepository {
  return repositoryInstance;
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

