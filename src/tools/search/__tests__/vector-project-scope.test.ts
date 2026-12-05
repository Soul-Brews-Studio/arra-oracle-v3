/**
 * #2955: a project-scoped hybrid/vector search must not return another project's document
 * through the vector leg. FTS already filtered `(project = ? OR project IS NULL)`; the vector
 * leg filtered by type only. Seeds A, B and a universal doc that all match by vector.
 */
import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDatabase } from '../../../db/index.ts';
import type { DatabaseConnection } from '../../../db/create.ts';
import { oracleDocuments } from '../../../db/schema.ts';
import { handleSearch } from '../../search.ts';
import type { ToolContext } from '../../types.ts';

const roots: string[] = [];
const conns: DatabaseConnection[] = [];
const savedVector = process.env.ORACLE_VECTOR_ENABLED;
afterEach(() => {
  conns.splice(0).forEach((c) => c.storage.close());
  roots.splice(0).forEach((r) => rmSync(r, { recursive: true, force: true }));
  if (savedVector === undefined) delete process.env.ORACLE_VECTOR_ENABLED; else process.env.ORACLE_VECTOR_ENABLED = savedVector;
});

const DOCS = [['doc-a', 'alpha'], ['doc-b', 'beta'], ['doc-u', null]] as const;

function ctx(): ToolContext {
  const root = mkdtempSync(join(tmpdir(), 'arra-vector-scope-'));
  roots.push(root);
  const conn = createDatabase(join(root, 'oracle.db'));
  conns.push(conn);
  const now = Date.now();
  for (const [id, project] of DOCS) {
    conn.db.insert(oracleDocuments).values({ id, type: 'learning', sourceFile: `ψ/${id}.md`, concepts: '[]', createdAt: now, updatedAt: now, indexedAt: now, project }).run();
    conn.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `opaque ${id}`, '');
  }
  const vectorStore = {
    name: 'fake-vector',
    query: async () => ({
      ids: DOCS.map(([id]) => id), documents: DOCS.map(([id]) => `semantic twin ${id}`),
      distances: [0.1, 0.1, 0.2], metadatas: DOCS.map(([id]) => ({ type: 'learning', source_file: `ψ/${id}.md` })),
    }),
  };
  return { db: conn.db, sqlite: conn.sqlite, repoRoot: root, vectorStore: vectorStore as any, vectorStatus: 'connected', version: 'test' };
}

async function search(mode: 'vector' | 'hybrid', project?: string) {
  process.env.ORACLE_VECTOR_ENABLED = '1';
  const res = await handleSearch(ctx(), { query: 'semantic twin', mode, project, limit: 10 });
  const body = JSON.parse(res.content[0].text);
  return { ids: (body.results as Array<{ id: string }>).map((r) => r.id).sort(), meta: body.metadata };
}

describe('vector retrieval honours the project scope', () => {
  for (const mode of ['vector', 'hybrid'] as const) {
    test(`project=alpha, mode=${mode}: alpha + universal, never beta`, async () => {
      const { ids, meta } = await search(mode, 'alpha');
      expect(ids).toEqual(['doc-a', 'doc-u']);
      expect(meta.project).toBe('alpha');
    });
  }

  test('unscoped vector search still returns every project', async () => {
    const { ids, meta } = await search('vector');
    expect(ids).toEqual(['doc-a', 'doc-b', 'doc-u']);
    expect(meta.project).toBeNull();
  });
});
