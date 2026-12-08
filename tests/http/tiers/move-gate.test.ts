// Who may move a note between tiers: with human_move off (the default) a person may only Delete (to archive)
// and Restore (archive back to the tier it left, or learning); an agent over MCP moves anywhere.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, post, postAsAgent, put, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const NOTE = '---\nid: n\ntype: learning\ntitle: N\n---\n\n# N\n\nbody\n';
const asPerson = async (source_file: string, tier: string) => {
  const res = await app.handle(post('http://local/api/tiers/move', { source_file, tier }));
  return { status: res.status, body: await json(res) };
};
const asAgent = async (source_file: string, tier: string) => {
  const res = await app.handle(postAsAgent('http://local/api/tiers/move', { source_file, tier }));
  return { status: res.status, body: await json(res) };
};
const tierOf = (id: string) => (h.sqlite.query('SELECT tier FROM oracle_documents WHERE id = ?').get(id) as { tier: string }).tier;

beforeAll(async () => {
  h = await tierHarness('move-gate');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
  h.put('ψ/memory/learnings/g.md', NOTE);
  h.addDoc({ id: 'g_0', sourceFile: 'ψ/memory/learnings/g.md', tier: 'learning' });
});
afterAll(() => h.restore());

test('GET /api/tiers says human_move is false by default', async () => {
  expect((await json(await app.handle(new Request('http://local/api/tiers')))).human_move).toBe(false);
});

test('a person cannot move between tiers by default; the note does not change', async () => {
  const r = await asPerson('ψ/memory/learnings/g.md', 'resonance');
  expect(r.status).toBe(403);
  expect(r.body.error).toBe('moving is agent-only');
  expect(tierOf('g_0')).toBe('learning');
});

test('a person may Delete (to archive), then Restore back to the tier it left', async () => {
  expect((await asPerson('ψ/memory/learnings/g.md', 'archive')).status).toBe(200);
  expect(tierOf('g_0')).toBe('archive');
  expect((await asPerson('ψ/memory/learnings/g.md', 'resonance')).status).toBe(403);
  expect((await asPerson('ψ/memory/learnings/g.md', 'learning')).status).toBe(200);
  expect(tierOf('g_0')).toBe('learning');
});

test('an agent over MCP moves anywhere', async () => {
  expect((await asAgent('ψ/memory/learnings/g.md', 'resonance')).status).toBe(200);
  expect(tierOf('g_0')).toBe('resonance');
});

test('human_move:true (PUT) opens moving to people, and GET reports it', async () => {
  const saved = await json(await app.handle(put('http://local/api/tiers', { human_move: true })));
  expect(saved.human_move).toBe(true);
  expect((await asPerson('ψ/memory/learnings/g.md', 'retro')).status).toBe(200);
  expect(tierOf('g_0')).toBe('retro');
  await app.handle(put('http://local/api/tiers', { human_move: false }));
  expect((await asPerson('ψ/memory/learnings/g.md', 'learning')).status).toBe(403);
});
