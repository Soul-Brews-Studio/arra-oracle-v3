// The two coverage counts behind /api/health: indexed = documents with a full-text row, linked = those with an
// entity link in their own tenant. Pinned on a small corpus because the queries were rewritten for speed.
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import * as schema from '../../src/db/schema.ts';
import { readEntityCoverageStats } from '../../src/search/entity-coverage.ts';

const dbs: Database[] = [];
afterEach(() => { while (dbs.length) dbs.pop()?.close(); });

function corpus(): Database {
  const sqlite = new Database(':memory:');
  migrate(drizzle(sqlite, { schema }), { migrationsFolder: join(import.meta.dir, '../../src/db/migrations') });
  dbs.push(sqlite);
  const now = Date.now();
  sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('b', 'b', 'active', ?, ?)").run(now, now);
  const doc = (id: string, tenant: string, fts: boolean) => {
    sqlite.prepare(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at)
      VALUES (?, ?, 'learning', ?, '[]', ?, ?, ?)`).run(id, tenant, `ψ/${id}.md`, now, now, now);
    if (fts) sqlite.prepare('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `text of ${id}`, '');
  };
  const link = (doc: string, tenant: string, entity: string) => sqlite.prepare(`INSERT INTO oracle_entity_links
    (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(`${tenant}:${doc}:${entity}`, tenant, doc, entity, entity.toLowerCase(), now, now);
  doc('a1', 'default', true); doc('a2', 'default', true); doc('a3', 'default', true);
  doc('a4', 'default', false); // no full-text row: not indexed, even with a link
  doc('b1', 'b', true); doc('b2', 'b', true);
  link('a1', 'default', 'Bun'); link('a1', 'default', 'Elysia'); // two links, one document
  link('a2', 'default', 'Bun');
  link('a4', 'default', 'Bun');
  link('b1', 'b', 'Bun');
  link('b2', 'default', 'Bun'); // a link filed under another tenant does not cover b2
  return sqlite;
}

test('per tenant: two links on one document count once, a document without a full-text row is not counted', () => {
  expect(readEntityCoverageStats(corpus(), 'default')).toMatchObject({ docsIndexed: 3, docsWithEntities: 2, docsMissingEntities: 1 });
});

test('another tenant is counted apart', () => {
  expect(readEntityCoverageStats(corpus(), 'b')).toMatchObject({ docsIndexed: 2, docsWithEntities: 1, docsMissingEntities: 1, ratio: 0.5 });
});

test('no tenant: the whole corpus', () => {
  expect(readEntityCoverageStats(corpus(), undefined)).toMatchObject({ docsIndexed: 5, docsWithEntities: 3, docsMissingEntities: 2 });
});
