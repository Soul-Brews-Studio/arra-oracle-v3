/** oracle_search and oracle_learn take a `tier` (src/tiers/): search filters and boosts, learn writes `tier:` and the row. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseConnection } from '@/db/create.ts';
import type { ToolContext } from '@/tools/types.ts';

// oracle_learn writes under REPO_ROOT, which config.ts fixes at import: point it at a temp dir first, then import.
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tier-mcp-root-'));
process.env.ORACLE_REPO_ROOT = sandbox;
process.env.ORACLE_DATA_DIR = path.join(sandbox, 'data');
const { createDatabase } = await import('@/db/index.ts');
const { handleLearn, learnToolDef } = await import('@/tools/learn.ts');
const { handleSearch, searchToolDef } = await import('@/tools/search.ts');

const dirs: string[] = [sandbox];
const conns: DatabaseConnection[] = [];
const savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;
beforeEach(() => { process.env.ORACLE_INDEXER_ENQUEUE = '1'; });
afterEach(() => {
  for (const c of conns.splice(0)) c.storage.close();
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
});

function makeCtx(): ToolContext {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-tier-mcp-'));
  dirs.push(dir);
  const conn = createDatabase(path.join(dir, 'oracle.db'));
  conns.push(conn);
  return { db: conn.db, sqlite: conn.sqlite, repoRoot: dir, vectorStore: null as unknown as ToolContext['vectorStore'], vectorStatus: 'unknown', version: 'test' };
}
const parse = (r: { content: Array<{ text: string }> }) => JSON.parse(r.content[0].text);

function seed(ctx: ToolContext, rows: Array<[string, string]>) {
  for (const [id, tier] of rows) {
    ctx.sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tier) VALUES (?, 'learning', ?, '[]', 1, 1, 1, ?)`).run(id, `ψ/${id}.md`, tier);
    ctx.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `quokka ${id} quokka`, '');
  }
}
const search = async (ctx: ToolContext, tier?: string) =>
  (parse(await handleSearch(ctx, { query: 'quokka', mode: 'fts', limit: 10, ...(tier ? { tier } : {}) })).results as Array<{ id: string }>).map((r) => r.id).sort();

test('oracle_search: default skips dream and archive, tier names them, the tool schema documents the argument', async () => {
  const ctx = makeCtx();
  seed(ctx, [['k-learning', 'learning'], ['k-reson', 'resonance'], ['k-dream', 'dream'], ['k-archive', 'archive']]);
  expect(await search(ctx)).toEqual(['k-learning', 'k-reson']);
  expect(await search(ctx, 'dream')).toEqual(['k-dream']);
  expect(await search(ctx, 'dream,archive')).toEqual(['k-archive', 'k-dream']);
  expect(await search(ctx, 'all')).toEqual(['k-archive', 'k-dream', 'k-learning', 'k-reson']);
  expect(searchToolDef.inputSchema.properties).toHaveProperty('tier');
  expect(learnToolDef.inputSchema.properties).toHaveProperty('tier');
});

test('oracle_search: tier takes a list, sort orders by ladder or by date, a bad sort is an error', async () => {
  const ctx = makeCtx();
  seed(ctx, [['k-learning', 'learning'], ['k-reson', 'resonance'], ['k-retro', 'retro']]);
  ctx.sqlite.run("UPDATE oracle_documents SET created_at = CASE id WHEN 'k-learning' THEN 30 WHEN 'k-reson' THEN 10 ELSE 20 END");
  const order = async (extra: object) => (parse(await handleSearch(ctx, { query: 'quokka', mode: 'fts', limit: 10, ...extra })).results as Array<{ id: string }>).map((r) => r.id);
  expect(await order({ tier: ['retro', 'learning'], sort: 'tier' })).toEqual(['k-learning', 'k-retro']);
  expect(await order({ sort: 'tier' })).toEqual(['k-reson', 'k-learning', 'k-retro']);
  expect(await order({ sort: 'newest' })).toEqual(['k-learning', 'k-retro', 'k-reson']);
  await expect(handleSearch(ctx, { query: 'quokka', mode: 'fts', sort: 'sideways' as never })).rejects.toThrow('Invalid sort');
});

test('oracle_search: a superseded hit comes back as its successor with a chain; an archived match does not appear', async () => {
  const ctx = makeCtx();
  seed(ctx, [['k-old', 'learning'], ['k-new', 'learning'], ['k-arch', 'archive']]);
  ctx.sqlite.run("UPDATE oracle_documents SET superseded_by = 'k-new', superseded_at = 5, superseded_reason = 'better' WHERE id = 'k-old'");
  ctx.sqlite.run("UPDATE oracle_fts SET content = 'marmoset only' WHERE id = 'k-new'");
  const body = parse(await handleSearch(ctx, { query: 'quokka', mode: 'fts', limit: 10 }));
  expect(body.results.map((r: { id: string }) => r.id)).toEqual(['k-new']);
  expect(body.results[0].chain).toMatchObject([{ id: 'k-old', source_file: 'ψ/k-old.md', superseded_at: new Date(5).toISOString(), reason: 'better' }]);
  const asked = parse(await handleSearch(ctx, { query: 'quokka', mode: 'fts', limit: 10, tier: 'superseded' }));
  expect(asked.results.map((r: { id: string }) => r.id)).toEqual(['k-old']);
});

test('oracle_search: a tier switched off in memory.tiers is not searched, even when named', async () => {
  const ctx = makeCtx();
  seed(ctx, [['k-learning', 'learning'], ['k-retro', 'retro']]);
  const { loadTiers } = await import('@/tiers/store.ts');
  const list = loadTiers(() => null).map((t) => (t.key === 'retro' ? { ...t, enabled: false } : t));
  ctx.sqlite.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('memory.tiers', ?, 1)").run(JSON.stringify(list));
  expect(await search(ctx)).toEqual(['k-learning']);
  expect(await search(ctx, 'retro')).toEqual([]);
});

test('oracle_learn with tier writes tier: frontmatter and the row; without it the row is learning', async () => {
  const ctx = makeCtx();
  const withTier = parse(await handleLearn(ctx, { pattern: `tiered learning ${Math.random()}`, tier: 'principle' }));
  expect(withTier.success).toBe(true);
  expect(fs.readFileSync(withTier.file, 'utf-8')).toMatch(/^tier: principle$/m);
  expect((ctx.sqlite.prepare('SELECT tier FROM oracle_documents WHERE id = ?').get(withTier.id) as { tier: string }).tier).toBe('principle');

  const plain = parse(await handleLearn(ctx, { pattern: `plain learning ${Math.random()}` }));
  expect(fs.readFileSync(plain.file, 'utf-8')).not.toMatch(/^tier:/m);
  expect((ctx.sqlite.prepare('SELECT tier FROM oracle_documents WHERE id = ?').get(plain.id) as { tier: string }).tier).toBe('learning');
  for (const f of [withTier.file, plain.file]) fs.rmSync(f, { force: true });
});

test('oracle_learn writes into an agents-only tier: agents are who that tier is for', async () => {
  const ctx = makeCtx();
  const res = parse(await handleLearn(ctx, { pattern: `dreamt by an agent ${Math.random()}`, tier: 'dream' }));
  expect(res.success).toBe(true);
  expect((ctx.sqlite.prepare('SELECT tier FROM oracle_documents WHERE id = ?').get(res.id) as { tier: string }).tier).toBe('dream');
  expect(fs.readFileSync(res.file, 'utf-8')).toMatch(/^tier: dream$/m);
});

test('oracle_learn rejects a tier that is not in the list, before writing any file', async () => {
  const ctx = makeCtx();
  const res = await handleLearn(ctx, { pattern: `rejected ${Math.random()}`, tier: 'nonsense' });
  expect(res.isError).toBe(true);
  expect(parse(res)).toMatchObject({ success: false });
  expect(parse(res).error).toContain('known tiers');
  expect((ctx.sqlite.prepare('SELECT COUNT(*) n FROM oracle_documents').get() as { n: number }).n).toBe(0);
});
