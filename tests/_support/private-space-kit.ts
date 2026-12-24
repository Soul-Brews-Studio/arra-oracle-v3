// A private space 'relic' (#3374) next to the all-spaces kit's spaces: one note and one trace in it, behind the real
// tenant-fetch layer with the search, files, traces and tenants routes mounted.
import { Elysia } from 'elysia';
import { dbMod, insert, TERM } from '@tests/_support/all-spaces-kit.ts';

process.env.ORACLE_PRIVATE_SPACES = 'relic';
export { TERM, dbMod };
const now = Date.now();
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('relic', 'relic', 'active', now, now);
insert('relic-note', 'relic', 'ψ/memory/relic-note.md', now + 500);
dbMod.db.insert(dbMod.traceLog).values({ traceId: 'relic-trace', tenantId: 'relic', query: 'relic session title', createdAt: now, updatedAt: now }).run();
dbMod.db.insert(dbMod.traceLog).values({ traceId: 'cedar-trace', tenantId: 'cedar', query: 'cedar trace', createdAt: now, updatedAt: now }).run();

const { default: searchRoutes } = await import('@/routes/search/routes.gen.ts');
const { default: filesRoutes } = await import('@/routes/files/routes.gen.ts');
const { default: tracesRoutes } = await import('@/routes/traces/routes.gen.ts');
const { default: tenantsRoutes } = await import('@/routes/tenants/routes.gen.ts');
const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
const app = new Elysia().use(searchRoutes).use(filesRoutes).use(tracesRoutes).use(tenantsRoutes);
const handler = FETCH_WRAPS['tenant-fetch']((request) => app.handle(request));

export const EVERYTHING = { 'X-Oracle-Tenant': '*' };
export const RELIC = { 'X-Oracle-Tenant': 'relic' };
export async function ask(route: string, headers: Record<string, string> = {}, init: RequestInit = {}) {
  const res = await handler(new Request(`http://local${route}`, { ...init, headers }));
  return { status: res.status, body: await res.json().catch(() => null) as any };
}
export { setEnv } from '@tests/_support/env-undo.ts';
