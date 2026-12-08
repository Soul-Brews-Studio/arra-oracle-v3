// GET /api/tiers/usage: per tier, what search returned vs what was then read (docs/memory-observability/SPEC.md).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const MIN = 60_000;

beforeAll(async () => {
  h = await tierHarness('usage');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
  h.addDoc({ id: 'r1', sourceFile: 'ψ/memory/resonance/r1.md', tier: 'resonance' });
  h.addDoc({ id: 'l1', sourceFile: 'ψ/memory/learnings/l1.md', tier: 'learning' });
  h.addDoc({ id: 'l2', sourceFile: 'ψ/memory/learnings/l2.md', tier: 'learning' });
  h.addDoc({ id: 'l3', sourceFile: 'ψ/memory/learnings/l3.md', tier: 'learning' });
  const now = Date.now();
  const search = (at: number, ids: string[]) => h.sqlite.prepare(
    'INSERT INTO search_log (query, type, mode, results_count, search_time_ms, created_at, results) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run('q', 'all', 'fts', ids.length, 1, at, JSON.stringify(ids.map((id) => ({ id }))));
  const read = (at: number, id: string) => h.sqlite.prepare(
    "INSERT INTO document_access (document_id, access_type, created_at) VALUES (?, 'read', ?)",
  ).run(id, at);
  search(now - 60 * MIN, ['r1', 'l1', 'l2']);
  read(now - 50 * MIN, 'r1');      // 10 min after: used
  read(now - 5 * MIN, 'l1');       // 55 min after: too late, noise
  read(now - 90 * MIN, 'l2');      // before the search: not use
  read(now - 2 * MIN, 'l3');       // never returned: read only
  search(now - 40 * 86_400_000, ['l3']); // outside 30 days
});
afterAll(() => h.restore());

test('returned vs used vs noise per tier, inside the window and the day range', async () => {
  const body = await json(await app.handle(new Request('http://local/api/tiers/usage')));
  expect(body.searches).toBe(1);
  const by = Object.fromEntries((body.tiers as Array<Record<string, number | string>>).map((t) => [t.tier, t]));
  expect(by.resonance).toMatchObject({ returned: 1, used: 1, noise: 0, used_ratio: 1 });
  expect(by.learning).toMatchObject({ returned: 2, used: 0, noise: 2, used_ratio: 0 });
  expect(by.learning.read).toBe(3);
});

test('a wider window counts the late read as use', async () => {
  const body = await json(await app.handle(new Request('http://local/api/tiers/usage?window_minutes=60')));
  const learning = (body.tiers as Array<Record<string, unknown>>).find((t) => t.tier === 'learning');
  expect(learning).toMatchObject({ returned: 2, used: 1, noise: 1 });
});
