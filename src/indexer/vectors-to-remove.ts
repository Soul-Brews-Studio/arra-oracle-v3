/**
 * The vector of a row outlives the row: it holds the text, and a caller without a space header still finds it. When a copy
 * of a private note is removed, or a note is handed to a private space, its id is written down here in the same transaction,
 * and stays until every configured vector store was asked and has no such vector of it (the last step of
 * `notes move-private-files --apply`, which the same command finishes). So is the id of a row that was closed and is not any more
 * (closed-notes.ts): its page says something else now, or it went. /api/health counts what is left.
 *
 * A note can have such an id again: a page is written anew, somebody chooses the id. Then the words say whose the vector is
 * (`removedVectors`): one whose words the note has now, all of them or a part, gives nothing away and is the note's, any other is the old one. Nobody gets an old one from a
 * store (src/vector/removed-copies.ts), and `closedAmong` closes the ids that no note has (`leftAmong`). What else a store has beside the words, a file's name, tags, a
 * project, was written with them and may be the private note's: beside the note's own words a reader gets what its row says now (`beside`).
 *
 * Kept as one settings row: it goes and comes with the database, also with a backup that is put back.
 */
import type { Database } from 'bun:sqlite';
import { conceptsFrom } from '@/routes/learn/content.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { FTS_CONTENT_BY_ID } from '../search/fts-lookup.ts';
import { noteIdsOf, privateIdsLower } from './private-docs.ts';
import { squeezed } from './same-words.ts';

const KEY = 'private_vectors_to_remove';
type Db = Pick<Database, 'prepare'>;

const hasSettings = (sqlite: Db) => sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'settings'").get() != null;

function read(sqlite: Db): string[] {
  if (!hasSettings(sqlite)) return [];
  const row = sqlite.prepare('SELECT value FROM settings WHERE key = ?').get(KEY) as { value: string | null } | null;
  return row?.value ? JSON.parse(row.value) as string[] : [];
}

function write(sqlite: Db, ids: string[]): void {
  if (!ids.length) { sqlite.prepare('DELETE FROM settings WHERE key = ?').run(KEY); return; }
  sqlite.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').run(KEY, JSON.stringify(ids), Date.now());
}

/** Inside the caller's transaction, with the removal of the rows. */
export function noteVectorsToRemove(sqlite: Db, ids: readonly string[]): void {
  if (!ids.length || !privateIdsLower().length || !hasSettings(sqlite)) return;
  write(sqlite, [...new Set([...read(sqlite), ...ids])]);
}

/** Ids whose old vectors may still be in a store. */
export const vectorsToRemove = (sqlite: Db): string[] => (privateIdsLower().length ? read(sqlite) : []);

export interface Removed {
  /** Of the note this vector's id belongs to, when that is one written down: does nobody, a private space or an open space have the id now? Undefined: it is not written down. */
  now(id: string): 'nobody' | 'private' | 'open' | undefined;
  /** Is this the old vector of an id that is written down? `text`: what the store has beside it; one that does not say it counts as old. */
  isOld(id: string, text: string | null | undefined): boolean;
  /** What a run puts beside a vector with this text, by the row its note has now. Null: no open note has the id. */
  beside(id: string, text?: string): Record<string, string> | null;
  /** Has this vector to go? Also one with the note's words, when what the store has beside them is not what is so now: once the old ones are out, nobody asks about the id any more. */
  mustGo(id: string, text: string | null | undefined, stored: unknown): boolean;
}
type Row = { space: string; type: string; source_file: string; concepts: string; project: string | null };
/** A number says nothing, nor does the id. Tags stand there as in the row, or with commas between them (`oracle_learn` and an index run): fewer or in another order is nothing else. */
const saysElse = (stored: unknown, now: Record<string, string>, id: string) => !stored || Object.entries(stored).some(([key, value]) =>
  value && typeof value !== 'number' && value !== id && value !== now[key]
  && !(key === 'concepts' && typeof value === 'string' && conceptsFrom(value).every((tag) => conceptsFrom(now.concepts).includes(tag))));

/** Null: nothing is written down. The closest note decides (its own id first), one with a row or one that is written down. */
export function removedVectors(sqlite: Db): Removed | null {
  const down = new Set(vectorsToRemove(sqlite)), priv = privateIdsLower();
  if (!down.size) return null;
  const row = sqlite.prepare("SELECT lower(COALESCE(tenant_id, 'default')) AS space, type, source_file, concepts, project FROM oracle_documents WHERE id = ?"), words = sqlite.prepare(FTS_CONTENT_BY_ID);
  const rowOf = (id: string) => row.get(id) as Row | null;
  const noteOf = (id: string) => { const notes = noteIdsOf(id), at = notes.findIndex((one) => down.has(one)); return at < 0 || notes.slice(0, at).some(rowOf) ? undefined : notes[at]; };
  const now = (note: string) => { const its = rowOf(note); return !its ? 'nobody' : priv.includes(its.space) ? 'private' : 'open'; };
  const isOld: Removed['isOld'] = (id, text) => {
    const note = noteOf(id), says = squeezed(withoutExpansions(text ?? ''));
    if (note === undefined) return false;
    const its = says && now(note) === 'open' ? words.get(note) as { content: string | null; concepts: string | null } | null : null;
    return !its || !squeezed(`${its.content ?? ''}\n${its.concepts ?? ''}`).includes(says); // an entity's vector has a name, and that may be one of the concepts
  };
  const beside = (id: string, text?: string): Record<string, string> | null => {
    const note = noteOf(id);
    if (note === undefined || now(note) !== 'open') return null;
    const { space: tenant_id, type, source_file, concepts, project } = rowOf(note)!, entity = id.slice(note.length).split(':entity:')[1]; // as src/vector/entities.ts and src/routes/vector/indexer-source.ts write it
    if (entity) return { entity: text ?? entity, source_doc_id: note, tenant_id, type: 'entity' };
    return { type, source_file, concepts, tenant_id, ...(project && { project }) };
  };
  return {
    now: (id) => { const note = noteOf(id); return note === undefined ? undefined : now(note); }, isOld, beside,
    mustGo: (id, text, stored) => { const its = beside(id, text ?? undefined); return isOld(id, text) || (its !== null && saysElse(stored, its, id)); },
  };
}

/** Of these ids (documents, chunks, entities), the ones that only have such a vector left: no note has the id now. */
export function leftAmong(sqlite: Db, ids: readonly string[]): Set<string> {
  const removed = removedVectors(sqlite);
  return new Set(removed ? ids.filter((id) => removed.now(id) === 'nobody') : []);
}

type StoredOf = (ids: string[]) => Promise<{ ids: string[]; documents: string[]; metadatas: unknown[] }>;
/** Of these ids of a store, the ones whose vector is the old one, or with `removed.mustGo` the ones that have to go. `storedOf` asks the store for what is beside those a note has again; one that cannot say has the old one. */
export async function oldAmong(removed: Removed, ids: readonly string[], storedOf?: StoredOf, is: Removed['mustGo'] = removed.isOld): Promise<Set<string>> {
  const old = new Set(ids.filter((id) => removed.now(id) !== undefined)), again = [...old].filter((id) => removed.now(id) === 'open');
  const { ids: stored, documents, metadatas } = again.length && storedOf ? await storedOf(again) : { ids: [], documents: [], metadatas: [] };
  const isOld = new Set(stored.filter((id, i) => is(id, documents[i], metadatas[i]))); // two rows of one id: an old LanceDB table has them
  for (const id of stored) if (!isOld.has(id)) old.delete(id);
  return old;
}

/** `left`: the ones a store still has, or could not be asked about. */
export function vectorsRemoved(sqlite: Db, left: Iterable<string>): void {
  if (hasSettings(sqlite) && read(sqlite).length) write(sqlite, [...new Set(left)]);
}
