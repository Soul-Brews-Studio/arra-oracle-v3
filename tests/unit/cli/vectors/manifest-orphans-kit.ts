// A temp world for `vectors manifest-orphans`: live manifest rows of every kind, in an in-memory db.
import { Database } from 'bun:sqlite';

export function orphanWorld() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE oracle_documents (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL);
    CREATE TABLE vector_index_manifest (id TEXT PRIMARY KEY, chunk_id TEXT NOT NULL, source_file TEXT NOT NULL, model_key TEXT NOT NULL,
      content_hash TEXT NOT NULL, updated_at INTEGER NOT NULL, indexed_at INTEGER NOT NULL);
  `);
  for (const [id, tenant] of [['d1', 'default'], ['a1', 'acme'], ['a2', 'acme']]) db.prepare('INSERT INTO oracle_documents VALUES (?, ?)').run(id, tenant);
  const row = (model: string, chunk: string) => db.prepare('INSERT INTO vector_index_manifest VALUES (?, ?, ?, ?, ?, 1, 1)').run(`${model}:${chunk}`, chunk, `${chunk}.md`, model, 'h');
  row('m', 'd1');                  // live default row: stays
  row('m#space:acme', 'a1');       // live named row: stays
  row('m#tenant:acme', 'a1');      // #3383-era row (vectors went to tenants/acme/): orphan
  row('m@acme', 'a1');             // legacy key: orphan
  row('m@acme', 'a2');             // legacy key: orphan
  row('m', 'a1');                  // index-model writes this for every non-private space: live, stays
  row('m', 'a1:entity:x');         // its entity chunk: live, stays
  row('other@acme', 'a1');         // another model, not configured here: left alone
  return { db, row, live: () => (db.query('SELECT id FROM vector_index_manifest ORDER BY id').all() as Array<{ id: string }>).map((r) => r.id) };
}
