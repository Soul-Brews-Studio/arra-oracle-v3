// Parser + view-model for /api/v1/vector/config (Settings tab, First-run tab).

export const ADAPTER_OPTIONS = ['sqlite-vec', 'lancedb', 'qdrant', 'chroma', 'cloudflare-vectorize', 'proxy', 'turbovec'] as const;
export type VectorAdapter = (typeof ADAPTER_OPTIONS)[number];
export const SWITCHABLE_BACKENDS: VectorAdapter[] = ['sqlite-vec', 'lancedb', 'qdrant', 'chroma'];
export const VECTOR_PROVIDERS = ['none', 'ollama', 'gemini', 'openai', 'cloudflare-ai', 'local', 'remote'] as const;
export const DEFAULT_ENGINE: VectorAdapter = 'sqlite-vec';

export type VectorConfigHealth = { ok: boolean; status: string; adapter?: string; endpoint?: string; error?: string };
export type VectorServerCollection = {
  collection: string;
  model: string;
  provider: string;
  adapter: VectorAdapter;
  service?: string;
  endpoint?: string;
  primary: boolean;
  enabled: boolean;
};
export type VectorRuntimeState = { enabled?: boolean; ready?: boolean; primary?: string; reason?: string; recommendedAction?: string | null };
export type VectorConfig = {
  source: 'file' | 'defaults';
  engine: VectorAdapter;
  enabled: boolean;
  resolutionEngine?: string;
  resolutionSource?: string;
  dataPath?: string;
  state?: VectorRuntimeState;
  collections: Record<string, VectorServerCollection>;
  docCounts: Record<string, number>;
  health: Record<string, VectorConfigHealth>;
};
export type VectorConfigRow = VectorServerCollection & { key: string; count?: number; health?: VectorConfigHealth };
export type VectorConfigDraft = Pick<VectorServerCollection, 'model' | 'provider' | 'adapter' | 'enabled'> & { service: string; endpoint: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
const str = (value: unknown): string | undefined => (typeof value === 'string' ? value : undefined);

export function safeAdapter(value: unknown): VectorAdapter {
  return typeof value === 'string' && (ADAPTER_OPTIONS as readonly string[]).includes(value) ? value as VectorAdapter : DEFAULT_ENGINE;
}

export function parseVectorConfig(value: unknown): VectorConfig {
  const body = isRecord(value) ? value : {};
  const config = isRecord(body.config) ? body.config : {};
  const raw = isRecord(config.collections) ? config.collections : {};
  const resolution = isRecord(body.resolution) ? body.resolution : {};
  const collections: Record<string, VectorServerCollection> = {};
  for (const [key, item] of Object.entries(raw)) {
    if (!isRecord(item)) continue;
    collections[key] = {
      collection: str(item.collection) ?? key,
      model: str(item.model) ?? key,
      provider: str(item.provider) ?? 'none',
      adapter: safeAdapter(item.adapter),
      service: str(item.service),
      endpoint: str(item.endpoint),
      primary: item.primary === true,
      enabled: item.enabled !== false,
    };
  }
  return {
    source: body.source === 'file' ? 'file' : 'defaults',
    engine: safeAdapter(body.engine),
    enabled: body.enabled === true,
    resolutionEngine: str(resolution.engine),
    resolutionSource: str(resolution.source),
    dataPath: str(config.dataPath),
    state: isRecord(body.state) ? body.state as VectorRuntimeState : undefined,
    collections,
    docCounts: isRecord(body.doc_counts) ? body.doc_counts as Record<string, number> : {},
    health: isRecord(body.health) ? body.health as Record<string, VectorConfigHealth> : {},
  };
}

export function toRows(config: VectorConfig): VectorConfigRow[] {
  return Object.entries(config.collections)
    .map(([key, item]) => ({ ...item, key, count: config.docCounts[key], health: config.health[key] }))
    .sort((a, b) => a.collection.localeCompare(b.collection));
}

export function draftFrom(row: VectorConfigRow): VectorConfigDraft {
  return { model: row.model, provider: row.provider, adapter: row.adapter, enabled: row.enabled, service: row.service ?? '', endpoint: row.endpoint ?? '' };
}

export function isDirty(row: VectorConfigRow, draft: VectorConfigDraft): boolean {
  const base = draftFrom(row);
  return (Object.keys(base) as (keyof VectorConfigDraft)[]).some((k) => base[k] !== draft[k]);
}

export function rowStatus(row: VectorConfigRow): string {
  return row.health?.status ?? (row.enabled ? 'unknown' : 'disabled');
}

export function healthStats(rows: VectorConfigRow[]) {
  const enabled = rows.filter((r) => r.enabled);
  const healthy = enabled.filter((r) => r.health?.ok).length;
  const disabled = rows.length - enabled.length;
  const down = enabled.length - healthy;
  return {
    total: rows.length, enabled: enabled.length, healthy, down, disabled,
    summary: `${healthy}/${enabled.length} enabled connections healthy · ${down} down · ${disabled} disabled`,
  };
}

export function enabledSummary(rows: VectorConfigRow[]): string {
  if (!rows.length) return 'No vector collections configured.';
  return `${rows.filter((r) => r.enabled).length}/${rows.length} collections enabled for vector search.`;
}

export function adapterStatus(rows: VectorConfigRow[]): string {
  if (!rows.length) return 'No vector collections configured.';
  const counts = new Map<string, number>();
  let healthy = 0;
  for (const row of rows) {
    counts.set(row.adapter, (counts.get(row.adapter) ?? 0) + 1);
    if (row.health?.ok) healthy += 1;
  }
  const text = [...counts.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([a, n]) => `${a} ${n}`).join(' · ');
  return `${rows.length} collections · ${text} · ${healthy}/${rows.length} healthy`;
}

export function currentAdapter(rows: VectorConfigRow[]): string {
  if (!rows.length) return 'none';
  return new Set(rows.map((r) => r.adapter)).size === 1 ? rows[0].adapter : 'mixed';
}

/** Body for PATCH /vector/config that sets one field on every collection. */
export function patchAllCollections(config: VectorConfig, patch: Partial<VectorServerCollection>) {
  return {
    collections: Object.fromEntries(Object.entries(config.collections).map(([key, item]) => [key, { ...item, ...patch }])),
  };
}
