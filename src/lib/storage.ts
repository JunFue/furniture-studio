import type { SavedProject } from "@/types/furniture";

export interface ProjectRepository {
  listProjects(): Promise<SavedProject[]>;
  getProject(id: string): Promise<SavedProject | null>;
  saveProject(project: SavedProject): Promise<SavedProject>;
  deleteProject(id: string): Promise<void>;
}

const PROJECTS_KEY = "joinerylab:projects:v1";
const SETTINGS_KEY = "joinerylab:settings:v1";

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
