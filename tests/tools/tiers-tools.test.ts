/** The five tier tools, called as an MCP client calls them (embedded: same routes, in-process), on a temp DB and a temp vault. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { tierHarness } from '@tests/http/tiers/_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let t: typeof import('@/tools/tiers.ts');
type Out = Record<string, any>;
const out = async (r: Promise<{ content: Array<{ text: string }>; isError?: boolean }> | { content: Array<{ text: string }>; isError?: boolean }): Promise<Out & { isError: boolean }> => {
  const res = await r;
  return { ...JSON.parse(res.content[0].text), isError: res.isError === true };
};

beforeAll(async () => {
  h = await tierHarness('tools');
  t = await import('@/tools/tiers.ts');
  h.addDoc({ id: 'a', sourceFile: 'ψ/memory/learnings/a.md', tier: 'learning', createdAt: 10, content: 'Alpha note\nbody' });
  h.addDoc({ id: 'b', sourceFile: 'ψ/memory/learnings/b.md', tier: 'learning', createdAt: 20, content: 'Beta note\nbody' });
  h.addDoc({ id: 'r', sourceFile: 'ψ/memory/resonance/r.md', tier: 'resonance', createdAt: 5 });
  h.addDoc({ id: 's', sourceFile: 'ψ/memory/learnings/s.md', tier: 'learning', createdAt: 1, supersededBy: 'b' });
  h.put('ψ/memory/learnings/a.md', '---\ntitle: A\n---\n# Alpha\n');
});
afterAll(() => h.restore());

test('every tier tool has a definition with a name, a description and an object schema', () => {
  for (const def of [t.tiersToolDef, t.tierDocsToolDef, t.tierSetToolDef, t.tierMoveToolDef, t.tierResolveToolDef]) {
    expect(def.name).toStartWith('oracle_tier');
    expect(def.description.length).toBeGreaterThan(40);
    expect(def.inputSchema.type).toBe('object');
  }
  expect(t.tierDocsToolDef.inputSchema.required).toEqual(['tier']);
  expect(t.tierMoveToolDef.inputSchema.required).toEqual(['source_file', 'tier']);
});

test('oracle_tiers: the ladder in order with counts, the superseded count and the views', async () => {
  const body = await out(t.handleTiers());
  expect(body.tiers.map((x: { key: string }) => x.key)).toEqual(['resonance', 'principle', 'memory', 'learning', 'retro', 'dream', 'bible', 'experience', 'religion', 'inbox', 'handoff', 'archive']);
  expect(body.tiers.map((x: { key: string; count: number }) => [x.key, x.count]).filter(([, n]: [string, number]) => n > 0)).toEqual([['resonance', 1], ['learning', 3]]);
  expect(body.tiers[0]).toMatchObject({ label: 'Resonance', enabled: true, search: 'boost', fade: 'never' });
  expect(body.superseded).toBe(1);
  expect(body.views).toEqual({ superseded: { enabled: true } });
});

test('oracle_tier_set, one tier: edit, move in the ladder, create, remove', async () => {
  const edit = await out(t.handleTierSet({ key: 'retro', label: 'Retros', color: '#112233', fade: 'slow', enabled: false }));
  expect(edit.action).toBe('patched');
  expect(edit.tiers.find((x: { key: string }) => x.key === 'retro')).toMatchObject({ label: 'Retros', color: '#112233', fade: 'slow', enabled: false });
  const moved = await out(t.handleTierSet({ key: 'retro', order: 0 }));
  expect(moved.tiers[0].key).toBe('retro');
  expect(moved.tiers.map((x: { order: number }) => x.order)).toEqual(moved.tiers.map((_: unknown, i: number) => i));
  const made = await out(t.handleTierSet({ key: 'lab', label: 'Lab', color: '#abcdef', search: 'ask', fade: 'fast', from: ['ψ/lab/**'] }));
  expect(made.action).toBe('created');
  expect(made.tiers.map((x: { key: string }) => x.key).slice(-2)).toEqual(['lab', 'archive']);
  const gone = await out(t.handleTierSet({ key: 'lab', remove: true }));
  expect(gone.action).toBe('removed');
  expect(gone.tiers.map((x: { key: string }) => x.key)).not.toContain('lab');
  await t.handleTierSet({ key: 'retro', enabled: true, label: 'Retro', order: 3 });
});

test('oracle_tier_set carries agents_only, and oracle_tiers shows it', async () => {
  expect((await out(t.handleTiers())).tiers.filter((x: { agents_only: boolean }) => x.agents_only).map((x: { key: string }) => x.key)).toEqual(['learning', 'dream']);
  const r = await out(t.handleTierSet({ key: 'dream', agents_only: false }));
  expect(r.tiers.find((x: { key: string }) => x.key === 'dream').agents_only).toBe(false);
  await t.handleTierSet({ key: 'dream', agents_only: true });
  expect(t.tierSetToolDef.inputSchema.properties).toHaveProperty('agents_only');
});

test('oracle_tier_set refuses what the editor refuses: archive beyond enabled/order, a bad value, no key', async () => {
  for (const args of [{ key: 'archive', label: 'Attic' }, { key: 'archive', search: 'normal' }, { key: 'archive', remove: true }, { key: 'retro', search: 'loud' }, { key: 'x' }, { color: '#fff' }]) {
    const r = await out(t.handleTierSet(args));
    expect([JSON.stringify(args), r.isError]).toEqual([JSON.stringify(args), true]);
  }
  expect((await out(t.handleTierSet({ key: 'archive', enabled: false }))).isError).toBe(false);
  await t.handleTierSet({ key: 'archive', enabled: true });
});

test('oracle_tier_set: key superseded takes enabled only; tiers + views replace the whole list', async () => {
  expect((await out(t.handleTierSet({ key: 'superseded', enabled: false }))).views).toEqual({ superseded: { enabled: false } });
  expect((await out(t.handleTierSet({ key: 'superseded', label: 'x' }))).isError).toBe(true);
  const whole = (await out(t.handleTiers())).tiers.map(({ count: _count, ...tier }: Out) => tier);
  const replaced = await out(t.handleTierSet({ tiers: whole.filter((x: { key: string }) => x.key !== 'dream'), views: { superseded: { enabled: true } } }));
  expect(replaced.tiers.map((x: { key: string }) => x.key)).not.toContain('dream');
  expect(replaced.views.superseded.enabled).toBe(true);
  expect((await out(t.handleTierSet({ tiers: [{ key: 'a' }] }))).isError).toBe(true);
  await t.handleTierSet({ tiers: whole });
});

test('oracle_tier_docs: rows of a tab, sorted, filtered; superseded rows carry their chain; a bad call is an error', async () => {
  const learning = await out(t.handleTierDocs({ tier: 'learning', sort: 'oldest' }));
  expect(learning.docs.map((d: { id: string }) => d.id)).toEqual(['s', 'a', 'b']);
  expect(learning.total).toBe(3);
  expect(learning.docs[1]).toMatchObject({ title: 'Alpha note', tier: 'learning' });
  expect((await out(t.handleTierDocs({ tier: 'learning', q: 'b.md' }))).docs.map((d: { id: string }) => d.id)).toEqual(['b']);
  expect((await out(t.handleTierDocs({ tier: 'learning', limit: 1, offset: 1, sort: 'newest' }))).docs.map((d: { id: string }) => d.id)).toEqual(['a']);
  const sup = await out(t.handleTierDocs({ tier: 'superseded' }));
  expect(sup.docs[0].id).toBe('s');
  expect(sup.docs[0].chain.map((c: { id: string }) => c.id)).toEqual(['s', 'b']);   // oldest first, the current note last
  expect(sup.docs[0].chain[1]).toMatchObject({ id: 'b', superseded_at: null, reason: null });
  expect((await out(t.handleTierDocs({ tier: 'learning', sort: 'sideways' }))).isError).toBe(true);
  expect((await out(t.handleTierDocs({}))).isError).toBe(true);
});

test('oracle_tier_move: writes the note, moves its rows; refuses an unknown tier or note', async () => {
  const moved = await out(t.handleTierMove({ source_file: 'ψ/memory/learnings/a.md', tier: 'principle' }));
  expect(moved).toMatchObject({ ok: true, wrote: 'frontmatter', reindexed: 1 });
  expect(h.read('ψ/memory/learnings/a.md')).toContain('tier: principle');
  expect(h.tierOf('ψ/memory/learnings/a.md')).toBe('principle');
  expect((await out(t.handleTierMove({ source_file: 'ψ/memory/learnings/a.md', tier: 'nope' }))).isError).toBe(true);
  expect((await out(t.handleTierMove({ source_file: 'ψ/nowhere.md', tier: 'retro' }))).isError).toBe(true);
});

test('oracle_tier_resolve: dry run by default; dry_run:false applies; the note that names its tier stays', async () => {
  h.sqlite.run("UPDATE oracle_documents SET tier = 'learning' WHERE id = 'r'");         // as an older index left it
  const dry = await out(t.handleTierResolve({}));
  expect(dry).toMatchObject({ moves: [{ from: 'learning', to: 'resonance', count: 1 }], total: 1, applied: false });
  expect(h.tierOf('ψ/memory/resonance/r.md')).toBe('learning');
  const done = await out(t.handleTierResolve({ dry_run: false }));
  expect(done).toMatchObject({ total: 1, applied: true });
  expect(h.tierOf('ψ/memory/resonance/r.md')).toBe('resonance');
  expect(h.tierOf('ψ/memory/learnings/a.md')).toBe('principle');                      // moved by its own frontmatter
});
