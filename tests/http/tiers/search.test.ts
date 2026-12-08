import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, put, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let search: { handle(r: Request): Response | Promise<Response> };
let tiersApp: { handle(r: Request): Response | Promise<Response> };
type Hit = { id: string; score: number; chain?: Array<{ id: string }>; live?: boolean };
const run = async (qs = '', q = 'zebrafish') => json(await search.handle(new Request(`http://local/api/search?q=${q}&mode=fts&limit=10${qs}`)));
const find = async (qs = '', q = 'zebrafish') => ((await run(qs, q)).results as Hit[]).map((r) => r.id);
const setTier = async (key: string, patch: object) => {
  const list = (await json(await tiersApp.handle(new Request('http://local/api/tiers')))).tiers.map((t: { key: string }) => (t.key === key ? { ...t, ...patch } : t));
  expect((await tiersApp.handle(put('http://local/api/tiers', { tiers: list }))).status).toBe(200);
};

beforeAll(async () => {
  h = await tierHarness('search');
  search = (await import('@/routes/search/routes.gen.ts')).default;
  tiersApp = (await import('@/routes/tiers/routes.gen.ts')).default;
  const docs: Array<[string, string, number]> = [['d-learning', 'learning', 300], ['d-resonance', 'resonance', 100], ['d-dream', 'dream', 200], ['d-archive', 'archive', 50], ['d-retro', 'retro', 400], ['d-bible', 'bible', 10]];
  for (const [id, tier, createdAt] of docs) h.addDoc({ id, sourceFile: `ψ/${id}.md`, tier, createdAt, content: `zebrafish ${id} zebrafish notes` });
});
afterAll(() => h.restore());

test('default search leaves out dream (ask), archive (hidden) and bible (a tier that is off)', async () => {
  const ids = await find();
  expect(ids.sort()).toEqual(['d-learning', 'd-resonance', 'd-retro']);
});

test('naming a tier reaches it, including ask and hidden ones, and only that tier; an off tier cannot be named in', async () => {
  expect(await find('&tier=dream')).toEqual(['d-dream']);
  expect(await find('&tier=archive')).toEqual(['d-archive']);
  expect((await find('&tier=resonance,retro')).sort()).toEqual(['d-resonance', 'd-retro']);
  expect((await find('&tier=all')).sort()).toEqual(['d-archive', 'd-dream', 'd-learning', 'd-resonance', 'd-retro']);
  expect(await find('&tier=bible')).toEqual([]);
});

test('archive stays reachable by name when its tab is switched off, and never by default', async () => {
  await setTier('archive', { enabled: false });
  expect(await find('&tier=archive')).toEqual(['d-archive']);
  expect(await find()).not.toContain('d-archive');
  await setTier('archive', { enabled: true });
});

test('a boosted tier multiplies the score by 1.25', async () => {
  const scores = async () => Object.fromEntries(((await run('&tier=resonance,retro')).results as Hit[]).map((r) => [r.id, r.score]));
  await setTier('resonance', { search: 'normal' });
  const plain = await scores();
  await setTier('resonance', { search: 'boost' });
  const boosted = await scores();
  expect(boosted['d-resonance'] / plain['d-resonance']).toBeCloseTo(1.25, 10);
  expect(boosted['d-retro']).toBe(plain['d-retro']);
});

test('sort=tier groups by ladder order; sort=newest orders by created_at; a bad sort is 400; limit and offset still describe the page', async () => {
  expect(await find('&sort=tier')).toEqual(['d-resonance', 'd-learning', 'd-retro']);
  expect(await find('&sort=newest')).toEqual(['d-retro', 'd-learning', 'd-resonance']);
  expect((await search.handle(new Request('http://local/api/search?q=zebrafish&sort=sideways'))).status).toBe(400);
  const page = await run('&sort=newest&limit=1&offset=1'.replace('limit=1', 'x=1'));
  expect(page.limit).toBe(10);
  const body = await json(await search.handle(new Request('http://local/api/search?q=zebrafish&mode=fts&limit=1&offset=1&sort=newest')));
  expect([body.limit, body.offset, body.results.map((r: Hit) => r.id)]).toEqual([1, 1, ['d-learning']]);
});

test('switching a tier off in memory.tiers takes it out of search; naming it does not bring it back', async () => {
  await setTier('retro', { enabled: false });
  expect(await find()).not.toContain('d-retro');
  expect(await find('&tier=retro')).toEqual([]);
  await setTier('retro', { enabled: true });
  await setTier('bible', { enabled: true });
  expect(await find('&tier=bible')).toEqual(['d-bible']);
  expect(await find()).toContain('d-bible');
});

test('a superseded hit shows up as a chain on its successor; an archived note that matches does not appear', async () => {
  h.addDoc({ id: 't-old', sourceFile: 'ψ/t-old.md', tier: 'learning', createdAt: 1, supersededBy: 't-mid', content: 'quokka original wording quokka' });
  h.addDoc({ id: 't-mid', sourceFile: 'ψ/t-mid.md', tier: 'learning', createdAt: 2, supersededBy: 't-new', content: 'quokka revised wording' });
  h.addDoc({ id: 't-new', sourceFile: 'ψ/t-new.md', tier: 'learning', createdAt: 3, content: 'marmoset current wording only' });
  h.addDoc({ id: 't-arch', sourceFile: 'ψ/t-arch.md', tier: 'archive', createdAt: 4, content: 'quokka archived wording quokka quokka' });
  h.sqlite.run('UPDATE oracle_documents SET superseded_at = 11, superseded_reason = ? WHERE id = ?', ['reworded', 't-old']);
  h.sqlite.run('UPDATE oracle_documents SET superseded_at = 22 WHERE id = ?', ['t-mid']);

  const hits = (await run('', 'quokka')).results as Hit[];
  expect(hits.map((r) => r.id)).toEqual(['t-new']);                       // old + mid folded into one result; archive absent
  expect(hits[0].chain!.map((c) => c.id)).toEqual(['t-old', 't-mid']);
  expect(hits[0].chain![0]).toMatchObject({ title: 'quokka original wording quokka', source_file: 'ψ/t-old.md', superseded_at: new Date(11).toISOString(), reason: 'reworded' });
  expect(hits[0].live).toBeUndefined();

  const asked = (await run('&tier=superseded', 'quokka')).results as Hit[];
  expect(asked.map((r) => r.id).sort()).toEqual(['t-mid', 't-old']);
  expect(asked.every((r) => (r.chain?.length ?? 0) === 3)).toBe(true);   // old, mid, and the current note last
  expect(((await run('&tier=archive', 'quokka')).results as Hit[]).map((r) => r.id)).toEqual(['t-arch']);
});

test('a result with no chain has no chain key', async () => {
  const hit = ((await run('', 'zebrafish')).results as Array<Record<string, unknown>>)[0];
  expect('chain' in hit).toBe(false);
});
