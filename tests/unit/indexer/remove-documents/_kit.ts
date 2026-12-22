// A made-up database for the note removal tests (#3456): notes in two spaces, each with a row in every table that keeps one.
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { createDatabase } from '@/db/index.ts';
import { NOTE_TABLES } from '@/indexer/remove-documents.ts';

type Conn = ReturnType<typeof createDatabase>;

export const newDbPath = () => path.join(tempDir('arra-remove-notes-'), 'oracle.db');

export function open(dbPath = newDbPath(), foreignKeys = true): Conn {
  const conn = createDatabase(dbPath);
  conn.sqlite.run(`PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
  return conn;
}

/** The rows other tables keep for a note that is already in oracle_documents. `shared` puts the id in a list with others. */
export function seedSideRows(sqlite: Conn['sqlite'], id: string, tenant: string, text = `text of ${id}`) {
  const run = (sql: string, ...args: Array<string | number>) => sqlite.query(sql).run(...args);
  run('INSERT INTO oracle_entity_links (id, tenant_id, document_id, entity, entity_key, weight, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, 1, 1)', `link:${id}`, tenant, id, 'Boat', 'boat');
  run('INSERT OR REPLACE INTO oracle_text_fingerprint (doc_id, tenant_id, fingerprint, chars) VALUES (?, ?, ?, 10)', id, tenant, `fp:${id}`);
  run("INSERT INTO node_field (tenant_id, node_id, field, delta, value_text) VALUES (?, ?, 'colour', 0, 'blue')", tenant, id);
  run("INSERT INTO oracle_thai_entities (document_id, tenant_id, content_hash, entities, updated_at) VALUES (?, ?, 'h', '[]', 1)", id, tenant);
  run('INSERT OR REPLACE INTO oracle_document_content (id, content) VALUES (?, ?)', id, text);
  run("INSERT INTO indexing_jobs (id, doc_id, model_key, collection) VALUES (?, ?, 'm', 'c')", `job:${id}`, id);
  addPointer(sqlite, tenant, `own-${id}`, id);
  addPointer(sqlite, tenant, 'shared', id);
}

export function addPointer(sqlite: Conn['sqlite'], tenant: string, key: string, id: string) {
  const row = pointer(sqlite, tenant, key);
  sqlite.query('INSERT OR REPLACE INTO oracle_pointer_index (id, tenant_id, kind, key, doc_ids, updated_at) VALUES (?, ?, ?, ?, ?, 1)')
    .run(`${tenant}:topic:${key}`, tenant, 'topic', key, JSON.stringify([...(row ?? []), id].sort()));
}

export function seedNote(sqlite: Conn['sqlite'], id: string, tenant = 'default', over: { sourceFile?: string; createdBy?: string } = {}) {
  sqlite.query('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, \'active\', 1, 1)').run(tenant, tenant);
  sqlite.query(`INSERT INTO oracle_documents (id, tenant_id, type, source_file, concepts, created_at, updated_at, indexed_at, created_by)
    VALUES (?, ?, 'learning', ?, '[]', 1, 1, 1, ?)`).run(id, tenant, over.sourceFile ?? `ψ/memory/learnings/${id}.md`, over.createdBy ?? 'indexer');
  sqlite.query('INSERT INTO oracle_fts (id, content, concepts) VALUES (?, ?, \'\')').run(id, `text of ${id}`);
  seedSideRows(sqlite, id, tenant);
}

/** The ids in one pointer list, or null when the row is gone. */
export function pointer(sqlite: Conn['sqlite'], tenant: string, key: string): string[] | null {
  const row = sqlite.query('SELECT doc_ids FROM oracle_pointer_index WHERE id = ?').get(`${tenant}:topic:${key}`) as { doc_ids: string } | null;
  return row && JSON.parse(row.doc_ids);
}

/** Where a note id is still found: table names, `oracle_documents` and `oracle_pointer_index` included. */
export function tablesHolding(sqlite: Conn['sqlite'], id: string): string[] {
  const tables = [['oracle_documents', 'id'], ['oracle_fts', 'id'], ...NOTE_TABLES] as Array<readonly [string, string]>;
  const found = tables.filter(([table, column]) => sqlite.query(`SELECT 1 FROM ${table} WHERE ${column} = ? LIMIT 1`).get(id) !== null).map(([table]) => table);
  const listed = sqlite.query('SELECT 1 FROM oracle_pointer_index WHERE EXISTS (SELECT 1 FROM json_each(doc_ids) WHERE value = ?) LIMIT 1').get(id);
  return (listed ? [...found, 'oracle_pointer_index'] : found).sort();
}

export const EVERY_TABLE = ['oracle_documents', 'oracle_fts', 'oracle_pointer_index', ...NOTE_TABLES.map(([table]) => table)].sort();
