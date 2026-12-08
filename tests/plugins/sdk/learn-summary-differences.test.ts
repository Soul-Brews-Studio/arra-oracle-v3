/**
 * What a session summary written through `host.documents.learn` (the sessions plugin, #3142) still does differently from
 * the one core wrote (`persistSessionSummary`, src/routes/sessions/store.ts, removed in the same change). The id, file,
 * `created_by`, tenant, concepts and the 201 body are core's (host-documents-learn-identity.test.ts); this file pins the rest,
 * recorded by running both writers on the same input before core's was deleted:
 *   1. the file footer is `*Added via Oracle Learn*` (core: `*Added via session auto-summary*`);
 *   2. `oracle_fts.content` holds the body without frontmatter (core indexed the whole file);
 *   3. the vector is embedded or queued (core wrote none);
 *   4. `project` comes from the repo root when it sits in a ghq tree (core left it null);
 *   5. no `learn_log` row, no `oracle_entity_links` and no `oracle_pointer_index` rows (core wrote all three: 1, 12 and 18 rows for the
 *      sample below); `src/workers/entity-backfill.ts` and `pointer-backfill.ts` add the last two later.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { openSdkTestDb } from './_db.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
let docs: ReturnType<typeof import('@/plugins/sdk/documents.ts').createHostDocuments>;
const savedEnqueue = process.env.ORACLE_INDEXER_ENQUEUE;
const ID = 'session-summary_diff-1';
const PATTERN = 'Shipped the host gaps in src/plugins/sdk/documents.ts, see https://example.com/x and #3142.\nSecond line.';
let written: { id: string; file: string; embedding: string };

beforeAll(async () => {
  process.env.ORACLE_INDEXER_ENQUEUE = '1';
  env = await openSdkTestDb();
  // a repo root inside a ghq-style tree, as a real server has: detectProject reads it
  const repo = path.join(env.root, 'github.com', 'acme', 'repo');
  fs.mkdirSync(repo, { recursive: true });
  const ctx = { db: env.dbMod.db, sqlite: env.dbMod.sqlite, repoRoot: repo, vectorStatus: 'connected', version: 'test' } as never;
  const mod = await import('@/plugins/sdk/documents.ts');
  mod.setHostDocumentsContext(async () => ctx);
  docs = mod.createHostDocuments({ search: true, get: true, list: true, learn: true, supersede: true, index: false });
  written = await docs.learn!({
    pattern: PATTERN, source: 'session-summary from rex', concepts: ['session-summary', 'session-diff-1', 'oracle-rex'],
    id: ID, sourceFile: `ψ/memory/session-summaries/diff-1.md`, createdBy: 'session_summary',
  }) as typeof written;
});
afterAll(() => {
  if (savedEnqueue === undefined) delete process.env.ORACLE_INDEXER_ENQUEUE; else process.env.ORACLE_INDEXER_ENQUEUE = savedEnqueue;
  env.close();
});

const count = (sql: string, param: string) => (env.dbMod.sqlite.prepare(sql).get(param) as { n: number }).n;

describe('a summary written through host.documents.learn, against core\'s own', () => {
  test('1. the file footer is the learning footer', () => {
    const file = fs.readFileSync(written.file, 'utf-8');
    expect(file).toEndWith('---\n*Added via Oracle Learn*\n');
    expect(file).not.toContain('session auto-summary');
  });

  test('2. the FTS row holds the body, not the frontmatter', () => {
    const { content } = env.dbMod.sqlite.prepare('SELECT content FROM oracle_fts WHERE id = ?').get(ID) as { content: string };
    expect(content).not.toContain('arra_id:');
    expect(content).toStartWith('# Shipped the host gaps');
  });

  test('3. the embedding is queued (ORACLE_INDEXER_ENQUEUE=1) or run inline; core wrote none', () => {
    expect(written.embedding).toBe('enqueued');
  });

  test('4. `project` is taken from the repo root when it is in a ghq tree: on the row and in the file', () => {
    expect(env.dbMod.sqlite.prepare('SELECT project FROM oracle_documents WHERE id = ?').get(ID)).toEqual({ project: 'github.com/acme/repo' });
    expect(fs.readFileSync(written.file, 'utf-8')).toContain('\nproject: github.com/acme/repo\n');
  });

  test('5. no learn_log row, no entity links, no pointer rows', () => {
    expect(count('SELECT COUNT(*) AS n FROM learn_log WHERE document_id = ?', ID)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM oracle_entity_links WHERE document_id = ?', ID)).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM oracle_pointer_index WHERE doc_ids LIKE ?', `%"${ID}"%`)).toBe(0);
  });
});
