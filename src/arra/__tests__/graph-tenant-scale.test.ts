/** The graph draws one tenant, and reads its text in one FTS pass (a per-row join held a 328k-row hub for minutes). */
import { expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { runWithTenant } from '../../middleware/tenant.ts';
import { buildGraph } from '../graph.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graph-tenant-'));
const db = new Database(':memory:');
db.run(`CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, type TEXT, source_file TEXT, concepts TEXT, origin TEXT, superseded_by TEXT, indexed_at INTEGER, tenant_id TEXT NOT NULL DEFAULT 'default')`);
db.run(`CREATE VIRTUAL TABLE oracle_fts USING fts5(id UNINDEXED, content, concepts)`);
db.run(`CREATE TABLE oracle_document_content (id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL);`);
const put = (id: string, tenant: string, n: number) => {
  db.query('INSERT INTO oracle_documents (id, type, source_file, concepts, origin, superseded_by, indexed_at, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, 'learning', `${id}.md`, '[]', null, null, n, tenant);
  db.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, ?)').run(id, `# Title of ${id}\nbody`, '');
};
put('mine', 'default', 1); put('older', 'default', 2);
for (let i = 0; i < 2000; i++) put(`neo:${i}`, 'neo', 100 + i);

const docs = (g: ReturnType<typeof buildGraph>) => g.nodes.filter((n) => n.kind === 'Document').map((n) => n.detail).sort();

// tenant_id is NOT NULL since migration 0022, as in this table: the graph filters with a plain = so it can use an index.
test('no tenant: only the default tenant, titles from the text', () => {
  const g = buildGraph(db, {}, dir);
  expect(docs(g)).toEqual(['mine', 'older']);
  expect(g.nodes.find((n) => n.detail === 'mine')?.label).toBe('Title of mine');
});

test('a tenant sees its own notes, newest first, up to the limit', async () => {
  const g = await runWithTenant('neo', () => buildGraph(db, { limit: 5 }, dir));
  expect(docs(g)).toEqual(['neo:1995', 'neo:1996', 'neo:1997', 'neo:1998', 'neo:1999']);
  expect(g.nodes.find((n) => n.detail === 'neo:1999')?.label).toBe('Title of neo:1999');
});
