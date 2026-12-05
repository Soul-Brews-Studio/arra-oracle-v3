import { isRecord } from './envelope';

/** Loose view of GET /api/v1/health — every field optional, the server shape has drifted before. */
export interface SubsystemHealth { status?: string; label?: string; detail?: string; critical?: boolean; data?: Record<string, unknown> }
export interface PluginHealthItem { name: string; status?: string; error?: string }
export interface HealthView {
  status?: string; healthStatus?: string; state?: string;
  server?: string; version?: string; port?: number; oracle?: string; sandbox?: string;
  uptime?: number | { seconds?: number }; uptimeSeconds?: number; uptimeSecondsBreakdown?: { seconds?: number };
  db?: string | { status?: string; path?: string }; dbStatus?: string; dbCheck?: { status?: string; path?: string };
  vectorStatus?: string; vectorReason?: string; vector?: { status?: string };
  pluginStatus?: string; pluginCount?: number; mcpToolCount?: number; mcp?: { toolCount?: number };
  plugins?: { count?: number; status?: string; items?: PluginHealthItem[] };
  subsystems?: Record<string, SubsystemHealth | undefined>;
}

export interface VectorProxyService {
  name: string; type?: string; endpoint?: string; status?: string; available?: boolean;
  health?: { status?: string; error?: string; checkedAt?: string };
}
export interface VectorHealthView { status?: string; proxy?: string; error?: string; engines?: unknown[]; services?: VectorProxyService[] }

export type Tone = 'ok' | 'warn' | 'bad';

export function statusTone(status?: string): Tone {
  const s = status?.toLowerCase();
  if (s === 'ok' || s === 'connected' || s === 'healthy' || s === 'up') return 'ok';
  if (s === 'degraded' || s === 'draining' || s === 'starting') return 'warn';
  return 'bad';
}

function rawSeconds(value: HealthView['uptime'] | undefined): number | undefined {
  if (typeof value === 'number') return value;
  return value?.seconds;
}

export function healthUptimeSeconds(health: HealthView | null): number | undefined {
  return health?.uptimeSeconds ?? rawSeconds(health?.uptimeSecondsBreakdown) ?? rawSeconds(health?.uptime);
}

export function formatSeconds(seconds?: number): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return 'unknown';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${Math.round(seconds % 60)}s`;
}

export function serverStatus(health: HealthView): string | undefined {
  return health.healthStatus ?? health.state ?? health.status;
}

export function databaseStatus(health: HealthView): string | undefined {
  const db = typeof health.db === 'string' ? health.db : health.db?.status;
  return health.subsystems?.database?.status ?? health.subsystems?.db?.status ?? health.dbStatus ?? db;
}

export function vectorStatus(health: HealthView): string | undefined {
  return health.subsystems?.vector?.status ?? health.vectorStatus ?? health.vector?.status;
}

export function pluginsStatus(health: HealthView): string | undefined {
  return health.subsystems?.plugins?.status ?? health.subsystems?.plugin?.status ?? health.pluginStatus ?? health.plugins?.status;
}

export function databasePath(health: HealthView): string | undefined {
  const dbPath = typeof health.db === 'object' && health.db ? health.db.path : undefined;
  const sub = health.subsystems?.database?.data?.path ?? health.subsystems?.db?.data?.path;
  return health.dbCheck?.path ?? dbPath ?? (typeof sub === 'string' ? sub : undefined);
}

export interface ProxyRow { name: string; status: string; endpoint: string; detail: string }

export function vectorProxyRows(vector: VectorHealthView | null): ProxyRow[] {
  const services = (vector?.services ?? []).filter((service) => service.type === 'proxy');
  if (services.length) {
    return services.map((service) => ({
      name: service.name,
      status: service.health?.status ?? service.status ?? (service.available ? 'up' : 'unknown'),
      endpoint: service.endpoint ?? 'not configured',
      detail: service.health?.error ?? service.health?.checkedAt ?? 'proxy service registered',
    }));
  }
  return vector?.proxy ? [{
    name: 'VECTOR_URL',
    status: vector.status ?? 'unknown',
    endpoint: vector.proxy,
    detail: vector.error ?? `${vector.engines?.length ?? 0} local engines bypassed by proxy health check`,
  }] : [];
}

export interface SubsystemRow { key: string; label: string; status: string; detail: string; critical: boolean }

/** `subsystems` as display rows, critical ones first, then by name. */
export function subsystemRows(health: HealthView): SubsystemRow[] {
  const entries = Object.entries(health.subsystems ?? {}).filter(([, v]) => isRecord(v)) as Array<[string, SubsystemHealth]>;
  return entries
    .map(([key, v]) => ({ key, label: v.label ?? key, status: v.status ?? 'unknown', detail: v.detail ?? '', critical: v.critical === true }))
    .sort((a, b) => Number(b.critical) - Number(a.critical) || a.key.localeCompare(b.key));
}

/** Plugin rows with unhealthy ones first, so a problem is never below the fold. */
export function pluginRows(health: HealthView): PluginHealthItem[] {
  const items = health.plugins?.items ?? [];
  const bad = (p: PluginHealthItem) => Boolean((p.status && p.status !== 'ok') || p.error);
  return [...items].sort((a, b) => Number(bad(b)) - Number(bad(a)) || a.name.localeCompare(b.name));
}
