// GET /api/tiers/usage counts one tenant's searches and reads (#3316): no header = the default tenant only, never every
// tenant; X-Oracle-Tenant picks another. search_log and document_access carry tenant_id.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let handle: (r: Request) => Promise<Response>;
const MIN = 60_000;

beforeAll(async () => {
  h = await tierHarness('usage-tenant');
  const app = (await import('@/routes/tiers/routes.gen.ts')).default;
  const { FETCH_WRAPS } = await import('@/middleware/chain.ts');
  const wrapped = FETCH_WRAPS['tenant-fetch']((r) => app.handle(r));
  handle = async (r) => wrapped(r);
  h.addDoc({ id: 'own', sourceFile: 'ψ/memory/learnings/own.md', tier: 'learning' });
  h.addDoc({ id: 'acme-1', sourceFile: 'ψ/memory/learnings/acme-1.md', tier: 'learning', tenant: 'acme' });
  h.addDoc({ id: 'acme-2', sourceFile: 'ψ/memory/resonance/acme-2.md', tier: 'resonance', tenant: 'acme' });
  const now = Date.now();
  const search = (tenant: string, ids: string[]) => h.sqlite.prepare(
    'INSERT INTO search_log (query, type, mode, results_count, search_time_ms, created_at, results, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run('q', 'all', 'fts', ids.length, 1, now - 60 * MIN, JSON.stringify(ids.map((id) => ({ id }))), tenant);
  const read = (tenant: string, id: string) => h.sqlite.prepare(
    "INSERT INTO document_access (document_id, access_type, created_at, tenant_id) VALUES (?, 'read', ?, ?)",
  ).run(id, now - 55 * MIN, tenant);
  search('default', ['own']);
  search('acme', ['acme-1', 'acme-2']);
  search('acme', ['acme-1']);
  read('acme', 'acme-1');
  read('acme', 'acme-2');
});
afterAll(() => h.restore());

const usage = async (headers: Record<string, string> = {}) => json(await handle(new Request('http://local/api/tiers/usage', { headers })));

test('no header counts the default tenant only', async () => {
  const body = await usage();
  expect(body.searches).toBe(1);
  expect(body.tiers).toEqual([expect.objectContaining({ tier: 'learning', returned: 1, used: 0, read: 0 })]);
});

test('X-Oracle-Tenant: acme counts acme only', async () => {
  const body = await usage({ 'X-Oracle-Tenant': 'acme' });
  expect(body.searches).toBe(2);
  const by = Object.fromEntries((body.tiers as Array<Record<string, unknown>>).map((t) => [t.tier, t]));
  expect(by.learning).toMatchObject({ returned: 1, used: 1, read: 1 });
  expect(by.resonance).toMatchObject({ returned: 1, used: 1, read: 1 });
});
