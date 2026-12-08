import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, post, put, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const resolve = async (body?: object) => json(await app.handle(post('http://local/api/tiers/resolve', body ?? {})));
const patch = (key: string, body: object) => app.handle(new Request(`http://local/api/tiers/${key}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const pairs = (r: { moves: Array<{ from: string; to: string; count: number }> }) => Object.fromEntries(r.moves.map((m) => [`${m.from}→${m.to}`, m.count]));
const tierOf = (id: string) => (h.sqlite.prepare('SELECT tier FROM oracle_documents WHERE id = ?').get(id) as { tier: string }).tier;

beforeAll(async () => {
  h = await tierHarness('resolve');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
  // rows as an older indexer left them: everything learning, principles and retros by their type
  h.addDoc({ id: 'r1', sourceFile: 'ψ/memory/resonance/a.md', type: 'principle', tier: 'learning' });
  h.addDoc({ id: 'r1b', sourceFile: 'ψ/memory/resonance/a.md', type: 'principle', tier: 'learning' });
  h.addDoc({ id: 'p1', sourceFile: 'ψ/memory/learnings/p.md', type: 'principle', tier: 'learning' });
  h.addDoc({ id: 'i1', sourceFile: 'ψ/inbox/note.md', tier: 'learning' });
  h.addDoc({ id: 'h1', sourceFile: 'ψ/inbox/handoff/h.md', tier: 'learning' });
  h.addDoc({ id: 'l1', sourceFile: 'ψ/memory/learnings/l.md', tier: 'learning' });
  h.addDoc({ id: 'old', sourceFile: 'ψ/memory/learnings/old-key.md', tier: 'pattern' });         // a key that no longer exists
  h.put('ψ/inbox/pinned.md', '---\ntier: learning\n---\nbody');                                  // says learning in its own file
  h.addDoc({ id: 'pin', sourceFile: 'ψ/inbox/pinned.md', tier: 'learning' });
  h.put('ψ/inbox/elsewhere.md', '---\ntier: religion\n---\nbody');                               // names an off tier
  h.addDoc({ id: 'rel', sourceFile: 'ψ/inbox/elsewhere.md', tier: 'religion' });   // as the indexer filed it
});
afterAll(() => h.restore());

test('dry run (the default) counts the moves and changes nothing', async () => {
  const report = await resolve();
  expect(report).toEqual({ moves: [{ from: 'learning', to: 'resonance', count: 2 }, { from: 'learning', to: 'principle', count: 1 }, { from: 'pattern', to: 'learning', count: 1 }], total: 4, applied: false });   // biggest first
  expect(tierOf('r1')).toBe('learning');
  expect(tierOf('old')).toBe('pattern');
  expect((await resolve({ dry_run: true })).applied).toBe(false);
});

test('off tiers are not filled (inbox and handoff are off), and a file that names a tier keeps it, even an off one', async () => {
  const moves = pairs(await resolve());
  expect(Object.keys(moves).join()).not.toContain('inbox');
  expect(Object.keys(moves).join()).not.toContain('religion');   // elsewhere.md says religion in its own file
  expect(tierOf('rel')).toBe('religion');
});

test('dry_run:false writes the tier column only, and a second run finds nothing to do', async () => {
  const before = h.read('ψ/inbox/pinned.md');
  const report = await resolve({ dry_run: false });
  expect(report).toMatchObject({ total: 4, applied: true });
  expect([tierOf('r1'), tierOf('r1b'), tierOf('p1'), tierOf('old'), tierOf('rel'), tierOf('i1'), tierOf('l1')]).toEqual(['resonance', 'resonance', 'principle', 'learning', 'religion', 'learning', 'learning']);
  expect(h.read('ψ/inbox/pinned.md')).toBe(before);
  expect(await resolve()).toEqual({ moves: [], total: 0, applied: false });
});

test('switching inbox and handoff on changes the rules; resolve then files the notes, handoff before inbox', async () => {
  expect(await resolve()).toMatchObject({ total: 0 });              // switching alone moves nothing
  await patch('inbox', { enabled: true });
  await patch('handoff', { enabled: true });
  const report = await resolve({ dry_run: false });
  expect(pairs(report)).toEqual({ 'learning→inbox': 1, 'learning→handoff': 1 });   // pinned.md says learning in its file: it stays
  expect([tierOf('i1'), tierOf('h1'), tierOf('pin')]).toEqual(['inbox', 'handoff', 'learning']);
});

test('switching a tier off sends its auto-filled notes back, removing a tier does the same, and files are untouched', async () => {
  await patch('inbox', { enabled: false });
  await patch('handoff', { remove: true });
  const report = await resolve({ dry_run: false });
  expect(pairs(report)).toEqual({ 'inbox→learning': 1, 'handoff→learning': 1 });
  expect([tierOf('i1'), tierOf('h1')]).toEqual(['learning', 'learning']);
});

test('the override file counts as a named tier too: step 0 of the order', async () => {
  h.put('ψ/memory/tier-overrides.json', JSON.stringify({ 'ψ/memory/learnings/l.md': 'dream' }));
  expect(pairs(await resolve({ dry_run: false }))).toEqual({ 'learning→dream': 1 });
  expect(tierOf('l1')).toBe('dream');
});

test('a rule edit through PUT is picked up too, and a big table moves in slices', async () => {
  for (let i = 0; i < 1200; i++) h.addDoc({ id: `bulk-${i}`, sourceFile: `ψ/bulk/n${i}.md`, tier: 'learning' });
  const list = (await json(await app.handle(new Request('http://local/api/tiers')))).tiers.map((t: { key: string }) => (t.key === 'retro' ? { ...t, from: ['ψ/bulk/**'] } : t));
  expect((await app.handle(put('http://local/api/tiers', { tiers: list }))).status).toBe(200);
  const report = await resolve({ dry_run: false });
  expect(pairs(report)['learning→retro']).toBe(1200);
  expect((h.sqlite.prepare("SELECT COUNT(*) n FROM oracle_documents WHERE tier = 'retro'").get() as { n: number }).n).toBe(1200);
});
