// Rerank signals with no tenant look links up under each candidate's own tenant (so the tenant/doc index
// applies instead of a scan of every link). Pinned: candidates from two tenants are both boosted, a link filed
// under a tenant that is not the document's is ignored, and a tenant-scoped call sees only its own links.
import { Database } from 'bun:sqlite';
import { afterEach, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { join } from 'node:path';
import * as schema from '../../src/db/schema.ts';
import { entitySignalsForCandidates } from '../../src/search/entity-ranking.ts';

const dbs: Database[] = [];
afterEach(() => { while (dbs.length) dbs.pop()?.close(); });

function corpus(): Database {
  const sqlite = new Database(':memory:');
  migrate(drizzle(sqlite, { schema }), { migrationsFolder: join(import.meta.dir, '../../src/db/migrations') });
  dbs.push(sqlite);
  const now = Date.now();
  sqlite.prepare("INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES ('b', 'b', 'active', ?, ?)").run(now, now);
  const doc = (id: string, tenant: string) => sqlite.prepare(`INSERT INTO oracle_documents
    (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at) VALUES (?, ?, 'learning', ?, '[]', ?, ?, ?)`)
    .run(id, tenant, `ψ/${id}.md`, now, now, now);
  const link = (doc: string, tenant: string, entity: string) => sqlite.prepare(`INSERT INTO oracle_entity_links
    (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(`${tenant}:${doc}:${entity}`, tenant, doc, entity, entity.toLowerCase(), now, now);
  doc('a1', 'default'); doc('b1', 'b'); doc('b2', 'b');
  link('a1', 'default', 'Elysia');
  link('b1', 'b', 'Elysia');
  link('b2', 'default', 'Elysia'); // filed under the wrong tenant
  return sqlite;
}

test('no tenant: candidates from every tenant are boosted by their own links', () => {
  const signals = entitySignalsForCandidates(corpus(), ['a1', 'b1', 'b2'], 'Elysia', undefined);
  expect([...signals.keys()].sort()).toEqual(['a1', 'b1']);
  expect(signals.get('b1')?.matches).toEqual(['Elysia']);
});

test('a tenant sees only its own links', () => {
  expect([...entitySignalsForCandidates(corpus(), ['a1', 'b1', 'b2'], 'Elysia', 'b').keys()]).toEqual(['b1']);
});

test('candidates that are not documents give no signals', () => {
  expect(entitySignalsForCandidates(corpus(), ['ghost'], 'Elysia', undefined).size).toBe(0);
});
