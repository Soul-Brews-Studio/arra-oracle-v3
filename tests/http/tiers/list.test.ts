import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => {
  h = await tierHarness('list');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('GET /api/tiers serves the twelve default tiers in ladder order, five of them off, archive locked, and the views', async () => {
  const res = await app.handle(new Request('http://local/api/tiers'));
  const body = await json(res);
  expect(res.status).toBe(200);
  expect(body.tiers.map((t: { key: string }) => t.key)).toEqual(['resonance', 'principle', 'memory', 'learning', 'retro', 'dream', 'bible', 'experience', 'religion', 'inbox', 'handoff', 'archive']);
  expect(body.tiers.map((t: { order: number }) => t.order)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  expect(body.tiers.filter((t: { enabled: boolean }) => !t.enabled).map((t: { key: string }) => t.key)).toEqual(['bible', 'experience', 'religion', 'inbox', 'handoff']);
  expect(body.views).toEqual({ superseded: { enabled: true } });
  expect(body.tiers.find((t: { key: string }) => t.key === 'archive')).toMatchObject({ locked: true, search: 'hidden' });
  expect(body.tiers.find((t: { key: string }) => t.key === 'dream')).toMatchObject({ search: 'ask' });
});

test('GET /api/tiers serves the saved list once memory.tiers is set', async () => {
  const saved = [{ key: 'mine', label: 'Mine', color: '#111', order: 0, enabled: true, search: 'normal', fade: 'normal', from: [] },
    { key: 'archive', label: 'Archive', color: '#222', order: 1, enabled: false, search: 'hidden', fade: 'none', from: [], locked: true }];
  h.dbMod.setSetting('memory.tiers', JSON.stringify(saved));
  const body = await json(await app.handle(new Request('http://local/api/tiers')));
  expect(body.tiers.map((t: { key: string }) => t.key)).toEqual(['mine', 'archive']);
  expect(body.tiers[1].enabled).toBe(false);
});

test('a corrupt memory.tiers value falls back to the defaults instead of failing the page', async () => {
  h.dbMod.setSetting('memory.tiers', '{not json');
  const body = await json(await app.handle(new Request('http://local/api/tiers')));
  expect(body.tiers).toHaveLength(12);
  h.dbMod.setSetting('memory.tiers', null);
});

test('GET /api/tiers?counts=true adds each tier\'s row count and the superseded count (oracle_tiers)', async () => {
  h.addDoc({ id: 'c1', sourceFile: 'ψ/c1.md', tier: 'resonance' });
  h.addDoc({ id: 'c2', sourceFile: 'ψ/c2.md', tier: 'learning', supersededBy: 'c1' });
  const body = await json(await app.handle(new Request('http://local/api/tiers?counts=true')));
  expect(body.tiers.find((t: { key: string }) => t.key === 'resonance').count).toBe(1);
  expect(body.tiers.find((t: { key: string }) => t.key === 'retro').count).toBe(0);
  expect(body.superseded).toBe(1);
  expect(body.views).toEqual({ superseded: { enabled: true } });
});
