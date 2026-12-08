import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from './_harness.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
const get = async (path: string) => json(await app.handle(new Request(`http://local/api/tiers/${path}`)));

beforeAll(async () => {
  h = await tierHarness('docs');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
  // one file in three chunks, two single-chunk files, one superseded file; bible vs learning
  for (const i of [0, 1, 2]) h.addDoc({ id: `p__chunk_${i}`, sourceFile: 'ψ/memory/resonance/p.md', tier: 'resonance', createdAt: 3000, content: i === 0 ? '# Nothing is Deleted\nAppend only, timestamps are truth.' : `chunk ${i}` });
  h.addDoc({ id: 'l1', sourceFile: 'ψ/memory/learnings/old.md', tier: 'learning', createdAt: 1000, content: 'Old note\nfirst body' });
  h.addDoc({ id: 'l2', sourceFile: 'ψ/memory/learnings/new.md', tier: 'learning', createdAt: 2000, content: '---\nid: x\n---\nNew note\nsecond body' });
  h.addDoc({ id: 'l3', sourceFile: 'ψ/memory/learnings/stale.md', tier: 'learning', createdAt: 500, supersededBy: 'l2' });
});
afterAll(() => h.restore());

test('GET /api/tiers/:key/docs collapses chunks to one row per source_file', async () => {
  const body = await get('resonance/docs');
  expect(body.total).toBe(1);
  expect(body.docs).toHaveLength(1);
  expect(body.docs[0]).toMatchObject({ source_file: 'ψ/memory/resonance/p.md', chunks: 3, tier: 'resonance', title: 'Nothing is Deleted', created_at: 3000 });
  expect(body.docs[0].preview).toContain('Append only');
});

test('docs are newest first, frontmatter is not the title, and limit/offset page through the files', async () => {
  const all = await get('learning/docs');
  expect(all.total).toBe(3);
  expect(all.docs.map((d: { source_file: string }) => d.source_file.split('/').pop())).toEqual(['new.md', 'old.md', 'stale.md']);
  expect(all.docs[0].title).toBe('New note');
  const page = await get('learning/docs?limit=1&offset=1');
  expect(page.docs.map((d: { source_file: string }) => d.source_file)).toEqual(['ψ/memory/learnings/old.md']);
  expect(page.total).toBe(3);
});

test('q filters by source file; an unknown tier is an empty page, not an error', async () => {
  const q = await get('learning/docs?q=old');
  expect(q.docs.map((d: { id: string }) => d.id)).toEqual(['l1']);
  expect(q.total).toBe(1);
  expect(await get('nope/docs')).toEqual({ docs: [], total: 0 });
});

test(':key = superseded is the view over superseded_by, and the note keeps its tier', async () => {
  const body = await get('superseded/docs');
  expect(body.total).toBe(1);
  expect(body.docs[0]).toMatchObject({ id: 'l3', tier: 'learning' });
});

test('sort: newest (default), oldest, title (by file name), relevance (name matches first); a bad sort is 400', async () => {
  const names = async (qs: string) => (await get(`learning/docs?${qs}`)).docs.map((d: { source_file: string }) => d.source_file.split('/').pop());
  expect(await names('sort=newest')).toEqual(['new.md', 'old.md', 'stale.md']);
  expect(await names('sort=oldest')).toEqual(['stale.md', 'old.md', 'new.md']);
  expect(await names('sort=title')).toEqual(['new.md', 'old.md', 'stale.md']);
  h.addDoc({ id: 'z1', sourceFile: 'ψ/memory/learnings/zeta.md', tier: 'learning', createdAt: 4000 });
  h.addDoc({ id: 'a1', sourceFile: 'ψ/memory/learnings/alpha-notes.md', tier: 'learning', createdAt: 100 });
  expect(await names('sort=title')).toEqual(['alpha-notes.md', 'new.md', 'old.md', 'stale.md', 'zeta.md']);
  // q matches a folder name for one file and a file name for another: relevance puts the file-name match first
  h.addDoc({ id: 'f1', sourceFile: 'ψ/memory/learnings/deep/plain.md', tier: 'learning', createdAt: 9000 });
  h.addDoc({ id: 'f2', sourceFile: 'ψ/memory/learnings/deep-thoughts.md', tier: 'learning', createdAt: 5 });
  expect(await names('sort=newest&q=deep')).toEqual(['plain.md', 'deep-thoughts.md']);
  expect(await names('sort=relevance&q=deep')).toEqual(['deep-thoughts.md', 'plain.md']);
  const res = await app.handle(new Request('http://local/api/tiers/learning/docs?sort=sideways'));
  expect(res.status).toBe(400);
});

test('the superseded view carries each note\'s chain, oldest -> newest', async () => {
  h.addDoc({ id: 's1', sourceFile: 'ψ/memory/learnings/s1.md', tier: 'learning', createdAt: 10, supersededBy: 's2', content: 'First draft\nbody' });
  h.addDoc({ id: 's2', sourceFile: 'ψ/memory/learnings/s2.md', tier: 'learning', createdAt: 20, supersededBy: 's3' });
  h.addDoc({ id: 's3', sourceFile: 'ψ/memory/learnings/s3.md', tier: 'learning', createdAt: 30 });
  h.sqlite.run('UPDATE oracle_documents SET superseded_at = 111, superseded_reason = ? WHERE id = ?', ['cleaner', 's1']);
  h.sqlite.run('UPDATE oracle_documents SET superseded_at = 222 WHERE id = ?', ['s2']);
  const body = await get('superseded/docs?q=memory/learnings/s');
  const s1 = body.docs.find((d: { id: string }) => d.id === 's1');
  expect(s1.chain.map((c: { id: string }) => c.id)).toEqual(['s1', 's2', 's3']);   // oldest first, the current note last
  expect(s1.chain[0]).toMatchObject({ title: 'First draft', source_file: 'ψ/memory/learnings/s1.md', superseded_at: new Date(111).toISOString(), reason: 'cleaner' });
  expect(s1.chain[2]).toMatchObject({ id: 's3', superseded_at: null, reason: null });
  expect((await get('learning/docs')).docs.every((d: { chain?: unknown }) => d.chain === undefined)).toBe(true);
});
