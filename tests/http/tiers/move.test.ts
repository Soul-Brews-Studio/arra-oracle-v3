import { afterAll, beforeAll, expect, test } from 'bun:test';
import { chmodSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLearningFile } from '@/indexer/parser.ts';
import { resolveTier } from '@/tiers/resolve.ts';
import { defaultTiers } from '@/tiers/defaults.ts';
import { loadOverrides } from '@/tiers/store.ts';
import { json, post, postAsAgent, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const move = async (source_file: string, tier: string) => {
  // as an agent: these tests are about how a move writes; who may move is tests/http/tiers/move-gate.test.ts
  const res = await app.handle(postAsAgent('http://local/api/tiers/move', { source_file, tier }));
  return { status: res.status, body: await json(res) };
};
const NOTE = '---\nid: n\ntype: learning\ntitle: N\n---\n\n# N\n\nbody text\n';
const OVERRIDES = 'ψ/memory/tier-overrides.json';

beforeAll(async () => {
  h = await tierHarness('move');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('a note inside the vault gets tier: in its own frontmatter, its rows follow, and the real parser agrees', async () => {
  const rel = 'ψ/memory/learnings/a.md';
  h.put(rel, NOTE);
  h.addDoc({ id: 'a_0', sourceFile: rel });
  h.addDoc({ id: 'a_1', sourceFile: rel });
  const { status, body } = await move(rel, 'principle');
  expect([status, body]).toEqual([200, { ok: true, wrote: 'frontmatter', reindexed: 2 }]);
  expect(h.read(rel)).toBe('---\nid: n\ntype: learning\ntitle: N\ntier: principle\n---\n\n# N\n\nbody text\n');
  expect(h.tierOf(rel)).toBe('principle');
  expect(h.exists(OVERRIDES)).toBe(false);
  // what a full reindex would compute from the file we just wrote
  const doc = parseLearningFile('a.md', h.read(rel), rel)[0];
  expect(resolveTier({ frontmatterTier: doc.tier_hint, sourceFile: rel, type: doc.type }, defaultTiers())).toBe('principle');
  // moving again replaces the line instead of stacking another
  await move(rel, 'retro');
  expect(h.read(rel).match(/^tier:/gm)).toEqual(['tier:']);
  expect(h.tierOf(rel)).toBe('retro');
});

test('a note with no frontmatter gets a block and keeps its text', async () => {
  const rel = 'ψ/memory/learnings/bare.md';
  h.put(rel, '# Bare\n\ntext\n');
  h.addDoc({ id: 'bare', sourceFile: rel });
  expect((await move(rel, 'resonance')).body.wrote).toBe('frontmatter');
  expect(h.read(rel)).toBe('---\ntier: resonance\n---\n# Bare\n\ntext\n');
});

test('files we must not edit go to tier-overrides.json and are left byte for byte: ψ/learn, symlinks, read-only, unclosed frontmatter', async () => {
  const cases: Record<string, string> = {
    'ψ/learn/org/repo/ψ/memory/x.md': NOTE,
    'ψ/memory/learnings/ro.md': NOTE,
    'ψ/memory/learnings/open.md': '---\nid: x\nno end of block\n',
  };
  for (const [rel, text] of Object.entries(cases)) { h.put(rel, text); h.addDoc({ id: rel, sourceFile: rel }); }
  chmodSync(join(h.vault, 'ψ/memory/learnings/ro.md'), 0o444);
  h.put('real.md', NOTE);
  symlinkSync(join(h.vault, 'real.md'), join(h.vault, 'ψ/memory/learnings/link.md'));
  h.addDoc({ id: 'link', sourceFile: 'ψ/memory/learnings/link.md' });
  for (const rel of [...Object.keys(cases), 'ψ/memory/learnings/link.md']) {
    expect([rel, (await move(rel, 'dream')).body.wrote]).toEqual([rel, 'override']);
    expect(h.tierOf(rel)).toBe('dream');
  }
  for (const [rel, text] of Object.entries(cases)) expect(h.read(rel)).toBe(text);
  expect(h.read('real.md')).toBe(NOTE);
  expect(loadOverrides(h.vault)).toMatchObject({ 'ψ/learn/org/repo/ψ/memory/x.md': 'dream', 'ψ/memory/learnings/link.md': 'dream' });
  // and the indexer reads it back as step 0
  expect(resolveTier({ sourceFile: 'ψ/learn/org/repo/ψ/memory/x.md', type: 'learning' }, defaultTiers(), loadOverrides(h.vault))).toBe('dream');
});

test('a later move that CAN edit the file writes the frontmatter and drops the stale override (step 0 would outrank it)', async () => {
  const rel = 'ψ/memory/learnings/ro.md';
  chmodSync(join(h.vault, rel), 0o644);
  const { body } = await move(rel, 'resonance');
  expect(body.wrote).toBe('frontmatter');
  expect(loadOverrides(h.vault)[rel]).toBeUndefined();
  expect(h.read(rel)).toContain('tier: resonance');
});

test('paths outside the vault are never written: absolute, ../ and a non-ψ markdown file', async () => {
  const outside = join(h.root, 'outside.md');
  writeFileSync(outside, NOTE);
  h.put('README.md', NOTE);
  for (const rel of [outside, '../outside.md', 'README.md']) {
    h.addDoc({ id: rel, sourceFile: rel });
    expect([rel, (await move(rel, 'dream')).body.wrote]).toEqual([rel, 'override']);
  }
  expect(h.read('README.md')).toBe(NOTE);
  expect(await Bun.file(outside).text()).toBe(NOTE);
});

test('unknown tier is 400, unindexed source_file is 404, an empty body is rejected, and nothing changes', async () => {
  const rel = 'ψ/memory/learnings/keep.md';
  h.put(rel, NOTE);
  h.addDoc({ id: 'keep', sourceFile: rel });
  expect(await move(rel, 'nope')).toMatchObject({ status: 400, body: { ok: false } });
  expect(await move('ψ/memory/learnings/not-indexed.md', 'resonance')).toMatchObject({ status: 404, body: { ok: false } });
  expect((await app.handle(postAsAgent('http://local/api/tiers/move', { source_file: '', tier: 'bible' }))).status).toBeGreaterThanOrEqual(400);
  expect(h.read(rel)).toBe(NOTE);
  expect(h.tierOf(rel)).toBe('learning');
});

test('moving to archive remembers the tier it left and when; the Archive tab shows both; moving out clears archived_at', async () => {
  const rel = 'ψ/memory/learnings/arch.md';
  h.put(rel, NOTE);
  h.addDoc({ id: 'arch_0', sourceFile: rel, tier: 'retro' });
  h.addDoc({ id: 'arch_1', sourceFile: rel, tier: 'retro' });
  const before = Date.now();
  expect((await move(rel, 'archive')).body).toMatchObject({ ok: true, reindexed: 2 });
  const rows = () => h.sqlite.prepare('SELECT tier, previous_tier, archived_at FROM oracle_documents WHERE source_file = ?').all(rel) as Array<{ tier: string; previous_tier: string | null; archived_at: number | null }>;
  expect(rows().map((r) => [r.tier, r.previous_tier])).toEqual([['archive', 'retro'], ['archive', 'retro']]);
  expect(rows().every((r) => r.archived_at! >= before)).toBe(true);

  const docs = await json(await app.handle(new Request('http://local/api/tiers/archive/docs')));
  const row = docs.docs.find((d: { source_file: string }) => d.source_file === rel);
  expect(row).toMatchObject({ tier: 'archive', previous_tier: 'retro', chunks: 2 });
  expect(row.archived_at).toBeGreaterThanOrEqual(before);
  const learning = await json(await app.handle(new Request('http://local/api/tiers/retro/docs')));
  expect(learning.docs.every((d: Record<string, unknown>) => !('archived_at' in d) && !('previous_tier' in d))).toBe(true);

  // archiving again keeps the first time and the tier it LEFT, not "archive"
  const first = rows()[0].archived_at;
  await move(rel, 'archive');
  expect(rows()[0]).toMatchObject({ tier: 'archive', previous_tier: 'retro', archived_at: first });

  // Restore: out of archive clears archived_at
  await move(rel, 'retro');
  expect(rows().map((r) => [r.tier, r.archived_at])).toEqual([['retro', null], ['retro', null]]);
});

test('the Archive tab answers when archive is switched off, and so does a tier that is off', async () => {
  await app.handle(new Request('http://local/api/tiers/archive', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }) }));
  await app.handle(new Request('http://local/api/tiers/handoff', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: false }) }));
  expect((await app.handle(new Request('http://local/api/tiers/archive/docs'))).status).toBe(200);
  expect((await app.handle(new Request('http://local/api/tiers/handoff/docs'))).status).toBe(200);
  await app.handle(new Request('http://local/api/tiers/archive', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ enabled: true }) }));
});
