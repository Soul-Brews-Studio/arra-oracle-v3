/** oracle_search with named tiers: the tier filter runs in the FTS query, before the candidate cap (peer search, 2026-12-08). */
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

test('oracle_search: a named tier is filtered inside the keyword query, so a big tier cannot crowd it out', async () => {
  const ctx = makeCtx();
  // 300 learning notes match better than the one principle note; the candidate pool is far smaller than 300.
  seed(ctx, Array.from({ length: 300 }, (_, i) => [`k-learn-${i}`, 'learning'] as [string, string]));
  ctx.sqlite.prepare(`INSERT INTO oracle_documents (id, type, source_file, concepts, created_at, updated_at, indexed_at, tier) VALUES ('k-principle', 'learning', 'ψ/k-principle.md', '[]', 1, 1, 1, 'principle')`).run();
  ctx.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run('k-principle', 'quokka once in a long text about other things entirely, so it ranks below the rest', '');
  const out = parse(await handleSearch(ctx, { query: 'quokka', mode: 'fts', limit: 5, tier: ['principle', 'bible', 'religion'] }));
  expect((out.results as Array<{ id: string }>).map((r) => r.id)).toEqual(['k-principle']);
});
