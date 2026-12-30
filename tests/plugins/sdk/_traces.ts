/** Shared by the host.traces tests (#3374): a throwaway db, a host for the plugin `relic`, raw seeds and an all-spaces entry. */
import { openSdkTestDb } from './_db.ts';
import type { HostTraces } from '@/plugins/sdk/types.ts';

export type TraceEnv = Awaited<ReturnType<typeof openSdkTestDb>> & {
  traces(needs?: string[], name?: string): HostTraces;
  seed(row: SeedRow): string;
  count(sql?: string, ...p: Array<string | number>): number;
  all<T = Record<string, unknown>>(sql: string, ...p: Array<string | number>): T[];
  allSpaces<T>(fn: () => Promise<T>): Promise<T>;
  inTenant<T>(tenant: string | undefined, fn: () => T): T;
};
export interface SeedRow { sessionId: string | null; query?: string; tenant?: string; by?: string | null; type?: string; updatedAt?: number; createdAt?: number; project?: string | null; parent?: string | null; prev?: string | null; next?: string | null; children?: string; status?: string; distilledTo?: string | null; awakening?: string | null }

export async function openTraceEnv(): Promise<TraceEnv> {
  const env = await openSdkTestDb();
  const { createHost } = await import('@/plugins/sdk/host.ts');
  const { runWithTenant, createTenantFetch } = await import('@/middleware/tenant.ts');
  let n = 0;
  const sqlite = env.dbMod.sqlite;
  return Object.assign(env, {
    traces: (needs = ['traces', 'traces.adopt'], name = 'relic') => createHost({ name, version: '1', dir: '/p', config: {}, host: { needs } }).traces!,
    seed(r: SeedRow) {
      const id = `seed-${++n}`;
      sqlite.query(`INSERT INTO trace_log (trace_id, tenant_id, query, query_type, session_id, created_by, project, parent_trace_id, prev_trace_id, next_trace_id,
        child_trace_ids, status, distilled_to_id, awakening, found_files, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[{"path":"a.md","type":"other"}]', ?, ?)`)
        .run(id, r.tenant ?? 'default', r.query ?? `first ask ${n}`, r.type ?? 'session', r.sessionId, r.by ?? null, r.project ?? null, r.parent ?? null, r.prev ?? null, r.next ?? null,
          r.children ?? '[]', r.status ?? 'raw', r.distilledTo ?? null, r.awakening ?? null, r.createdAt ?? 1_700_000_000_000, r.updatedAt ?? 1_700_000_000_000);
      return id;
    },
    count: (sql = 'SELECT COUNT(*) AS n FROM trace_log', ...p: Array<string | number>) => (sqlite.query(sql).get(...p) as { n: number }).n,
    all: <T>(sql: string, ...p: Array<string | number>) => sqlite.query(sql).all(...p) as T[],
    inTenant: runWithTenant,
    async allSpaces<T>(fn: () => Promise<T>): Promise<T> {
      let out: { v?: T; e?: unknown } = {};
      const handler = createTenantFetch((async () => { try { out = { v: await fn() }; } catch (e) { out = { e }; } return new Response('ok'); }) as never, () => null);
      await handler(new Request('http://x/', { headers: { 'X-Oracle-Tenant': '*' } }));
      if ('e' in out) throw out.e;
      return out.v as T;
    },
  });
}

/** Run `fn` with ORACLE_TENANT_TOKENS set, restored after. */
export async function withTokens<T>(value: string | undefined, fn: () => Promise<T>): Promise<T> {
  const saved = process.env.ORACLE_TENANT_TOKENS;
  if (value === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = value;
  try { return await fn(); } finally { if (saved === undefined) delete process.env.ORACLE_TENANT_TOKENS; else process.env.ORACLE_TENANT_TOKENS = saved; }
}
