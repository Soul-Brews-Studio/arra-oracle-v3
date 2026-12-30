/**
 * Whose is a file in a shared folder? The move takes a file only on evidence that a private space wrote it, and leaves it
 * where anything speaks against that: the wrong answer takes another space's only copy. A row or a trace may name a path
 * its space did not write, so the name alone is not enough.
 */
import type { Database } from 'bun:sqlite';
import { isIndexCopy, isPartOf, writesNoFile, type IdRow } from '@/indexer/index-copy.ts';
import { isTextOf, olderThan, SLACK_MS } from '@/indexer/file-evidence.ts';
import { readHead } from '@/indexer/note-head.ts';
import { whoseFile } from '@/indexer/whose-file.ts';

export type Row = IdRow & { created_at: number; indexed_at: number; project?: string | null };
export const ROW = 'id, source_file, tenant_id, created_by, created_at, indexed_at, project';
/** Rows a tool stored for this file (not a copy an index run made, not a row that wrote no file). */
export const writers = (rows: Row[]) => rows.filter((row) => !writesNoFile(row) && !isIndexCopy(row));

/** The file says that it is a note of this space, and neither its head nor its place names another one. In a shared folder a person typed that:
 * the server writes these words into the space's own folder. Nobody without the files in hand can. Alone it moves nothing. */
export function saysItIs(file: string, from: string, space: string): boolean {
  const head = readHead(file);
  return head?.spaces.length === 1 && whoseFile(from, head).names.join() === space;
}

/** May the file of these private notes be taken? `foreign`: every row of another space on the same file. `says`: it says itself that it is this space's. */
export function wroteFile(sqlite: Database, file: string, mine: Row[], foreign: Row[], says: boolean): boolean {
  if (mine.length === 0) return false;
  const ids = mine.map((row) => row.id);
  if (!foreign.every((row) => isIndexCopy(row, ids))) return false; // another space's own note is on it
  if (says) return true; // a tool of this space stored a note for this very file, and a person who has looked says the same
  const born = Math.min(...mine.map((row) => row.created_at));
  if (olderThan(file, born) || foreign.some((row) => row.indexed_at < born - SLACK_MS)) return false; // there before the note
  // Never on the name alone: a note whose file was removed leaves its name free for anybody's new file.
  return isTextOf(sqlite, file, ids); // the file has the last word: its text, or the note's id in it
}

/** The file is gone. Are these rows of other spaces copies of these notes? Only what is named after the note counts. */
export function copiesOfNote(mine: Row[], foreign: Row[]): Row[] {
  const ids = mine.map((row) => row.id);
  return foreign.filter((row) => ids.some((id) => isPartOf(row.id.slice(row.id.startsWith(`${row.tenant_id}:`) ? row.tenant_id!.length + 1 : 0), id)));
}
