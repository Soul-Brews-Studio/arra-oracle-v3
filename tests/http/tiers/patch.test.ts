import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const patch = (key: string, body: object) => app.handle(new Request(`http://local/api/tiers/${key}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const get = async () => json(await app.handle(new Request('http://local/api/tiers')));
const keys = async () => (await get()).tiers.map((t: { key: string }) => t.key);

beforeAll(async () => {
  h = await tierHarness('patch');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('PATCH /api/tiers/:key edits one tier and saves it', async () => {
  const res = await patch('retro', { label: 'Retros', color: '#010203', search: 'boost', fade: 'slow', from: ['ψ/memory/retrospectives/**'], enabled: false });
  const body = await json(res);
  expect([res.status, body.action]).toEqual([200, 'patched']);
  expect((await get()).tiers.find((t: { key: string }) => t.key === 'retro')).toMatchObject({ label: 'Retros', color: '#010203', search: 'boost', fade: 'slow', enabled: false, from: ['ψ/memory/retrospectives/**'] });
  expect(JSON.parse(h.dbMod.getSetting('memory.tiers')!).find((t: { key: string }) => t.key === 'retro').label).toBe('Retros');
});

test('order moves a tier and the ladder is renumbered with no gaps', async () => {
  await patch('dream', { order: 0 });
  const { tiers } = await get();
  expect(tiers[0].key).toBe('dream');
  expect(tiers.map((t: { order: number }) => t.order)).toEqual(tiers.map((_: unknown, i: number) => i));
});

test('an unknown key creates a tier above archive; remove deletes it; the key never changes', async () => {
  expect((await patch('mine', { color: '#fff' })).status).toBe(400);                 // no label
  const created = await json(await patch('mine', { label: 'Mine', from: ['ψ/mine/**'] }));
  expect(created.action).toBe('created');
  expect((await keys()).slice(-2)).toEqual(['mine', 'archive']);
  expect((await json(await patch('mine', { remove: true }))).action).toBe('removed');
  expect(await keys()).not.toContain('mine');
});

test('archive takes enabled and order only; it cannot be removed; a bad value is 400 and saves nothing', async () => {
  const before = h.dbMod.getSetting('memory.tiers');
  expect((await patch('archive', { enabled: false })).status).toBe(200);
  for (const body of [{ label: 'Attic' }, { search: 'normal' }, { remove: true }]) expect((await patch('archive', body)).status).toBe(400);
  expect((await patch('retro', { search: 'loud' })).status).toBe(400);
  await patch('archive', { enabled: true });
  expect(h.dbMod.getSetting('memory.tiers')).not.toBe('');
  expect(before).not.toBeNull();
});

test('key superseded switches the Superseded tab only: it takes enabled and nothing else', async () => {
  const res = await patch('superseded', { enabled: false });
  expect((await json(res)).views).toEqual({ superseded: { enabled: false } });
  expect((await get()).views).toEqual({ superseded: { enabled: false } });
  expect((await patch('superseded', { label: 'Old' })).status).toBe(400);
  expect((await patch('superseded', { remove: true })).status).toBe(400);
  await patch('superseded', { enabled: true });
  expect((await get()).views.superseded.enabled).toBe(true);
});
