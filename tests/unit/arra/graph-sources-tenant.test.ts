/** The default sources list names only the current tenant's origins, never another tenant's (#3383). */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { runWithTenant } from '@/middleware/tenant.ts';
import { buildGraph } from '@/arra/graph.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-sources-tenant-'));
const db = new Database(':memory:');
db.run(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, concepts TEXT, origin TEXT, superseded_by TEXT, indexed_at INTEGER, tenant_id TEXT NOT NULL DEFAULT 'default')`);
db.run(`CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts)`);
db.run(`CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);`);
const put = (id: string, tenant: string, origin: string) =>
  db.query('INSERT INTO oracle_documents (id, type, source_file, concepts, origin, superseded_by, indexed_at, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, 'learning', `${id}.md`, '[]', origin, null, 1, tenant);
put('mine', 'default', 'hub:alpha'); put('theirs', 'neo', 'hub:relic-secret');

test('default sources do not list another tenant origin', () => {
  const g = buildGraph(db, {}, dir);
  expect(g.sources.join(',')).not.toContain('relic-secret');
});

test('a tenant sees its own origins only', async () => {
  const g = await runWithTenant('neo', () => buildGraph(db, {}, dir));
  expect(g.sources.join(',')).toContain('relic-secret');
  expect(g.sources.join(',')).not.toContain('alpha');
});
