/**
 * The sqlite-vec file, read with plain SQLite (#3458): no extension and no adapter, so the copy still works once the engine
 * has left core. vec0 keeps a text-keyed table in two shadow tables: `<name>_vec_rowids` (id, chunk, place in the chunk) and
 * `<name>_vec_vector_chunks00` (the chunk's float32 vectors end to end). The file is opened read-only.
 */
import { Database } from 'bun:sqlite';

export interface SourceCollection { name: string; dimensions: number }
export interface SourceRow { id: string; text: string; metadata: string; vector: Float32Array }

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function openSource(file: string): Database {
  const db = new Database(file, { readonly: true });
  db.run('PRAGMA busy_timeout = 10000'); // a running server may be writing
  return db;
}

export function sourceCollections(db: Database): SourceCollection[] {
  const rows = db.query("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND sql LIKE '%USING vec0(%'").all() as Array<{ name: string; sql: string }>;
  return rows.map(({ name, sql }) => {
    const collection = name.replace(/_vec$/, ''), dimensions = Number(/float\s*\[\s*(\d+)\s*\]/i.exec(sql)?.[1]);
    if (!NAME.test(collection) || !name.endsWith('_vec') || !dimensions) throw new Error(`${name}: not a collection this command knows how to read`);
    return { name: collection, dimensions };
  }).sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** The ids both tables hold, which is what a search of the old store can answer, and how many sit in one table only. */
export function sourceIds(db: Database, { name }: SourceCollection): { ids: string[]; incomplete: number } {
  const count = (table: string) => (db.query(`SELECT COUNT(*) AS n FROM "${table}"`).get() as { n: number }).n;
  return db.transaction(() => {
    const ids = (db.query(`SELECT r.id AS id FROM "${name}_vec_rowids" r JOIN "${name}_meta" m ON m.id = r.id ORDER BY r.chunk_id, r.chunk_offset`).all() as Array<{ id: string }>).map((row) => row.id);
    return { ids, incomplete: count(`${name}_meta`) + count(`${name}_vec_rowids`) - 2 * ids.length };
  })();
}

/**
 * The rows of these ids that are still there, read in one transaction, so one state of the file. A chunk's blob is some
 * megabytes: it is read once and cut here, not once for every row.
 */
export function sourceRows(db: Database, { name, dimensions }: SourceCollection, ids: string[]): SourceRow[] {
  const bytes = dimensions * 4;
  return db.transaction(() => {
    const rows = db.query(`SELECT m.id AS id, m.document AS text, m.metadata AS metadata, r.chunk_id AS chunk, r.chunk_offset AS place
      FROM "${name}_meta" m JOIN "${name}_vec_rowids" r ON r.id = m.id WHERE m.id IN (SELECT value FROM json_each(?))`)
      .all(JSON.stringify(ids)) as Array<{ id: string; text: string; metadata: string; chunk: number; place: number }>;
    const blob = db.query(`SELECT vectors FROM "${name}_vec_vector_chunks00" WHERE rowid = ?`);
    const chunks = new Map<number, Uint8Array>();
    return rows.map(({ id, text, metadata, chunk, place }) => {
      if (!chunks.has(chunk)) chunks.set(chunk, (blob.get(chunk) as { vectors: Uint8Array } | null)?.vectors ?? new Uint8Array());
      const vector = chunks.get(chunk)!.slice(place * bytes, (place + 1) * bytes);
      if (vector.byteLength !== bytes) throw new Error(`${name}: a stored vector has another size than the collection says`);
      return { id, text, metadata, vector: new Float32Array(vector.buffer) };
    });
  })();
}
