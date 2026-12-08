import { afterEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createDatabase } from '@/db/index.ts';
import { oracleDocuments } from '@/db/schema.ts';
import type { DatabaseConnection } from '@/db/create.ts';
import type { ToolContext } from '@/tools/types.ts';
import { handleSearch } from '@/tools/search.ts';

const tempRoots: string[] = [];
const connections: DatabaseConnection[] = [];

function tempRoot(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempRoots.push(dir);
  return dir;
}

function parse(response: { content: Array<{ text: string }> }) {
  return JSON.parse(response.content[0].text);
}

function makeCtx(): ToolContext {
  const dbPath = path.join(tempRoot('arra-mcp-search-supersede-'), 'oracle.db');
  const connection = createDatabase(dbPath);
  connections.push(connection);
  const now = Date.now();
  connection.db.insert(oracleDocuments).values([{
    id: 'old-supersede-doc',
    type: 'learning',
    sourceFile: 'ψ/memory/old.md',
    concepts: JSON.stringify(['supersede']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
    supersededBy: 'new-supersede-doc',
    supersededAt: now - 1000,
    supersededReason: 'newer MCP memory',
  }, {
    id: 'new-supersede-doc',
    type: 'learning',
    sourceFile: 'ψ/memory/new.md',
    concepts: JSON.stringify(['supersede']),
    createdAt: now,
    updatedAt: now,
    indexedAt: now,
  }]).run();
  connection.sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)')
    .run('old-supersede-doc', 'legacy supersede unique mcp result', 'supersede');
  return {
    db: connection.db,
    sqlite: connection.sqlite,
    repoRoot: tempRoot('arra-mcp-search-repo-'),
    vectorStore: { name: 'mock-vector' } as any,
    vectorStatus: 'connected',
    version: 'test-version',
  };
}

afterEach(() => {
  for (const connection of connections.splice(0)) connection.storage.close();
  for (const dir of tempRoots.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

test('oracle_search folds a superseded hit into its live successor as a chain (memory tiers: Superseded is searched as a trace)', async () => {
  const ctx = makeCtx();
  const body = parse(await handleSearch(ctx, { query: 'legacy supersede unique', mode: 'fts', limit: 5 }));
  expect(body.results).toHaveLength(1);
  expect(body.results[0]).toMatchObject({ id: 'new-supersede-doc', chain: [{ id: 'old-supersede-doc', source_file: 'ψ/memory/old.md', reason: 'newer MCP memory' }] });
  expect(body.results[0].chain).toHaveLength(1);
});

test('oracle_search includes inline supersede successor fields (tier=superseded asks for the old note itself)', async () => {
  const ctx = makeCtx();
  const body = parse(await handleSearch(ctx, {
    query: 'legacy supersede unique',
    mode: 'fts',
    limit: 5,
    tier: 'superseded',
  }));

  expect(body.results).toHaveLength(1);
  expect(body.results[0]).toMatchObject({
    id: 'old-supersede-doc',
    superseded_by: 'new-supersede-doc',
    superseded_reason: 'newer MCP memory',
    // 'low', not 'medium': this fixture holds 2 documents, so bm25 has no
    // discriminating power and FTS5 returns rank ~0 — i.e. the match carries no
    // information. normalizeFtsScore used to map rank 0 to a score of 1.0 (a
    // perfect match) because it read |rank| backwards; it now maps it to ~0.
    // The supersede fields below are what this test is actually guarding.
    confidence: { level: 'low' },
    provenance: { source: 'fts', source_file: 'ψ/memory/old.md' },
  });
  expect(body.results[0].confidence.signals).toContain('matched by keyword search');
  expect(body.results[0].superseded_at).toMatch(/T.*Z$/);
});
