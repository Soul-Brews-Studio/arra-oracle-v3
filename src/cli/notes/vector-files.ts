/**
 * What the vector stores on this disk hold of private notes. A store keeps the text beside each vector, and a caller without a
 * space header finds it there, whatever oracle.db says. So the files are read themselves: every collection, configured or not, of
 * both engines, also the entity collections.
 *
 * A vector is a finding when its row is a private space's, or a copy the move takes out, when its id is written down and its text, or what is
 * beside it, is not what a note under that id says now (vectors-to-remove.ts), or when it has no row and its id or its words are a private note's. Any other
 * vector with a live row of another space is that space's own.
 */
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { noteIdsOf, strangeId } from '@/indexer/private-docs.ts';
import { noteFinder, type PrivateNote } from '@/indexer/private-note-copies.ts';
import { removedVectors } from '@/indexer/vectors-to-remove.ts';
import { isPrivateSpace } from '@/middleware/private-spaces.ts';
import { parsedOrNull } from '@/vector/adapters/sqlite-vec-guarded.ts';

export interface VectorFiles { sqliteVec: string[]; lance: string[] }
export interface Leftover { engine: 'sqlite-vec' | 'lancedb'; file: string; collection: string; ids: string[] }
/** `beside`: the metadata, as the store keeps it. */
type Entry = { id: string; text: string; beside: string | null };
type Judge = (entries: Iterable<Entry>) => string[];

/** The stores below a data dir (the shared ones, and those of named spaces that are not private), and those the settings name. */
export function vectorFilesIn(dataDir: string, extra: Array<string | undefined> = []): VectorFiles {
  const tenants = path.join(dataDir, 'tenants');
  const spaces = fs.existsSync(tenants) ? fs.readdirSync(tenants).filter((space) => !isPrivateSpace(space)).map((space) => path.join(tenants, space)) : [];
  const all = [...[dataDir, ...spaces].flatMap((dir) => [path.join(dir, 'vectors.db'), path.join(dir, 'lancedb')]), ...extra.filter((item): item is string => !!item && !item.includes('://'))];
  const there = [...new Set(all.map((item) => path.resolve(item)))].filter((item) => fs.existsSync(item));
  return { sqliteVec: there.filter((item) => fs.statSync(item).isFile()), lance: there.filter((item) => fs.statSync(item).isDirectory()) };
}

/** This server's own: its data dir, and every place vector-server.json or the environment names. */
export async function ownVectorFiles(): Promise<VectorFiles> {
  const { ORACLE_DATA_DIR } = await import('@/config.ts');
  const { loadVectorConfig, configToModels } = await import('@/vector/config.ts');
  const config = loadVectorConfig();
  const named = config ? Object.values(configToModels(config)).map((model) => model.dataPath) : [];
  return vectorFilesIn(ORACLE_DATA_DIR, [process.env.ORACLE_VECTOR_DB_PATH, ...named]);
}

/** `going`: ids of rows the move takes out or hands over. */
export function judgeOf(sqlite: Database, readNotes: () => PrivateNote[], going: ReadonlySet<string>): Judge {
  let finder: ReturnType<typeof noteFinder> | null = null; // the notes are read when the first vector is
  const row = sqlite.query("SELECT COALESCE(tenant_id, 'default') AS space FROM oracle_documents WHERE id = ?"), removed = removedVectors(sqlite);
  const known = new Map<string, boolean>();
  // The closest note decides (its own id first): one that goes, or one with a row. With no such note at all the id and the words do.
  const has = (id: string, text: string): boolean => {
    if (strangeId(id)) return true;
    const notes = noteIdsOf(id);
    for (const one of notes) {
      if (going.has(one)) return true;
      const live = row.get(one) as { space: string } | null;
      if (live) return isPrivateSpace(live.space);
    }
    const entity = id.includes(':entity:'); // an entity's text is a name: its note decides
    return notes.some((one) => (one !== id && known.get(one)) || (finder ??= noteFinder(sqlite, readNotes()))(one, entity ? '' : text));
  };
  return (entries) => {
    const out: string[] = [];
    for (const { id, text, beside } of entries) {
      if (!known.get(id)) known.set(id, has(id, text));
      if (known.get(id) || removed?.mustGo(id, text, parsedOrNull(beside ?? ''))) out.push(id); // the words say it, of each vector by itself: another collection may have the one of the note that has the id now
    }
    return out;
  };
}

/** The same error, with the store it is about: a server may have several, and a person has to look at that one. */
export const about = (file: string, error: unknown): Error => { const says = error instanceof Error ? error.message : String(error); return new Error(says.includes(file) ? says : `${file}: ${says}`, { cause: error }); };

export type Open = (file: string) => Database;
const readOnly: Open = (file) => new Database(file, { readonly: true });

/** The sqlite-vec files. They are plain tables beside the vectors, so no extension is loaded. An unreadable file throws. */
export function leftInSqliteVec(files: string[], judge: Judge, open: Open = readOnly): Leftover[] {
  const out: Leftover[] = [];
  for (const file of files) {
    let db: Database | null = null;
    try {
      db = open(file);
      const tables = (db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%\\_meta' ESCAPE '\\'").all() as Array<{ name: string }>).map(({ name }) => name.slice(0, -5));
      for (const collection of mainFirst(tables)) {
        const columns = (db.query(`PRAGMA table_info("${collection}_meta")`).all() as Array<{ name: string }>).map(({ name }) => name);
        if (!columns.includes('id') || !columns.includes('document')) continue;
        const ids = judge(db.query(`SELECT id, document AS text, ${columns.includes('metadata') ? 'metadata' : 'NULL'} AS beside FROM "${collection}_meta"`).iterate() as Iterable<Entry>);
        if (ids.length) out.push({ engine: 'sqlite-vec', file, collection, ids });
      }
    } catch (error) { throw about(file, error); } finally { db?.close(); }
  }
  return out;
}

export async function leftInLance(dirs: string[], judge: Judge): Promise<Leftover[]> {
  const out: Leftover[] = [];
  for (const file of dirs) {
    if (!fs.readdirSync(file).some((name) => name.endsWith('.lance'))) continue;
    const { connect } = await import('@lancedb/lancedb');
    const db = await connect(file);
    try {
      for (const collection of mainFirst(await db.tableNames())) {
        const table = await db.openTable(collection);
        try {
          const rows = await table.query().select(['id', 'text', 'metadata']).toArray() as Array<{ id: unknown; text: unknown; metadata: string | null }>;
          const ids = judge(rows.map((row) => ({ id: String(row.id), text: String(row.text ?? ''), beside: row.metadata })));
          if (ids.length) out.push({ engine: 'lancedb', file, collection, ids });
        } finally { table.close(); }
      }
    } catch (error) { throw about(file, error); } finally { db.close(); }
  }
  return out;
}

/** The entity collection of a model after its main one: the words are there. */
const mainFirst = (names: string[]) => [...names].sort((a, b) => Number(a.endsWith('_entities')) - Number(b.endsWith('_entities')) || a.localeCompare(b));
/** The notes (or chunks) these vectors are of: an entity's are every note its id can be a part of, any other vector's is its own id. */
export const idsOf = (found: Leftover[]): Set<string> => new Set(found.flatMap(({ collection, ids }) => ids.flatMap((id) => { const shorter = collection.endsWith('_entities') ? noteIdsOf(id).slice(1) : []; return shorter.length ? shorter : [id]; })));
export const vectorsIn = (found: Leftover[]): number => found.reduce((sum, { ids }) => sum + ids.length, 0);
