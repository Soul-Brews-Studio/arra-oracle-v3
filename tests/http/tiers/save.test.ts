import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, put, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const tier = (key: string, extra: object = {}) => ({ key, label: key[0].toUpperCase() + key.slice(1), color: '#123456', order: 0, enabled: true, search: 'normal', fade: 'normal', from: [], ...extra });
const archive = () => tier('archive', { search: 'hidden', fade: 'none', locked: true });
const list = async () => (await json(await app.handle(new Request('http://local/api/tiers')))).tiers as Array<{ key: string; order: number }>;

beforeAll(async () => {
  h = await tierHarness('save');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('PUT /api/tiers saves a valid list to memory.tiers and GET returns it, order renumbered', async () => {
  const res = await app.handle(put('http://local/api/tiers', { tiers: [tier('zeta', { order: 5 }), tier('alpha', { order: 1, enabled: false }), { ...archive(), order: 9 }] }));
  expect(res.status).toBe(200);
  expect((await list()).map((t) => `${t.key}:${t.order}`)).toEqual(['alpha:0', 'zeta:1', 'archive:2']);
  expect(JSON.parse(h.dbMod.getSetting('memory.tiers')!)).toHaveLength(3);
});

test('PUT /api/tiers rejects duplicate keys, bad keys, and a missing or renamed archive, and saves nothing', async () => {
  const before = h.dbMod.getSetting('memory.tiers');
  const cases: Array<[string, unknown[]]> = [
    ['duplicate key', [tier('a'), tier('a'), archive()]],
    ['uppercase key', [tier('Bad'), archive()]],
    ['key with a space', [{ ...tier('x'), key: 'has space' }, archive()]],
    ['archive removed', [tier('a')]],
    ['archive renamed', [tier('a'), { ...archive(), label: 'Attic' }]],
    ['bad search mode', [{ ...tier('a'), search: 'loud' }, archive()]],
  ];
  for (const [name, tiers] of cases) {
    const res = await app.handle(put('http://local/api/tiers', { tiers }));
    const body = await json(res);
    expect([name, res.status]).toEqual([name, 400]);
    expect(body.errors.length).toBeGreaterThan(0);
  }
  expect(h.dbMod.getSetting('memory.tiers')).toBe(before);
});

test('PUT /api/tiers keeps archive locked even when the body forgets the flag', async () => {
  await app.handle(put('http://local/api/tiers', { tiers: [tier('a'), { ...archive(), locked: undefined }] }));
  expect((await json(await app.handle(new Request('http://local/api/tiers')))).tiers.find((t: { key: string }) => t.key === 'archive').locked).toBe(true);
});

test('PUT /api/tiers saves the Superseded switch (views), alone or with tiers, and GET returns it', async () => {
  expect((await app.handle(put('http://local/api/tiers', { views: { superseded: { enabled: false } } }))).status).toBe(200);
  expect((await json(await app.handle(new Request('http://local/api/tiers')))).views).toEqual({ superseded: { enabled: false } });
  const kept = (await json(await app.handle(new Request('http://local/api/tiers')))).tiers.length;
  expect(kept).toBeGreaterThan(0);                                   // the list was not touched
  expect((await app.handle(put('http://local/api/tiers', { views: { superseded: { enabled: 'maybe' } } }))).status).toBe(400);
  expect((await app.handle(put('http://local/api/tiers', {}))).status).toBe(400);
  await app.handle(put('http://local/api/tiers', { views: { superseded: { enabled: true } } }));
});

test('PUT /api/tiers refuses an archive that is searchable', async () => {
  const res = await app.handle(put('http://local/api/tiers', { tiers: [tier('a'), { ...archive(), search: 'normal' }] }));
  expect(res.status).toBe(400);
  expect((await json(res)).errors.join()).toContain('hidden');
});
