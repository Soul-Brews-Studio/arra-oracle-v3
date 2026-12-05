// Storage backend viewer API: GET /api/v1/settings/system (storage + embedder + migrations).
import { v1Json } from './vector';

export interface SettingsSystemStorage {
  activeBackend?: string | null;
  configuredBackend?: string | null;
  defaultBackend?: string | null;
  dbPath?: string | null;
  dataDir?: string | null;
  repoRoot?: string | null;
}
export interface SettingsSystemMigrations {
  status?: string;
  tablePresent?: boolean;
  appliedCount?: number;
  availableCount?: number;
  pendingCount?: number;
  latestKnown?: string | null;
  latestAppliedAt?: string | null;
}
export interface SettingsSystemEmbedder {
  source?: string;
  backend?: string;
  model?: string | null;
  url?: string | null;
  dimensions?: number | null;
  collections?: Array<{ key: string; collection: string; model: string; provider?: string; adapter?: string; primary?: boolean }>;
}
export interface SettingsSystemResponse {
  storage: SettingsSystemStorage;
  migrations?: SettingsSystemMigrations;
  embedder?: SettingsSystemEmbedder;
}

export async function getSettingsSystem(): Promise<SettingsSystemResponse> {
  const body = await v1Json<Partial<SettingsSystemResponse>>('/settings/system');
  return { ...body, storage: body.storage ?? {} };
}
