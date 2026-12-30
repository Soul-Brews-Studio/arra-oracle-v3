/**
 * Which rows of other projects were made by a run of this very folder.
 *
 * A row says `ψ/inbox/x.md` and the project `inbox`, or `ψ/memory/learnings/x.md` and the project its head names, and nothing in it says which folder the page was read from: the notes
 * folder, or that of any project (the Vaults page). A whole run of the notes folder speaks of a project as soon as one page there does, and anybody may leave a hand-off that names one. So
 * every run writes down which notes of other projects it read, and a page that is not in a folder takes only those out (smart-delete.ts).
 *
 * One setting for a space and a folder: a hash for each row, no name.
 */
import type { Database } from 'bun:sqlite';
import type { OracleDocument } from '../types.ts';
import { realOf } from './row-source.ts';

/** `own`: the project the folder itself is of, in small letters (project-detect.ts). */
export interface Folder { space: string; root: string; own: string | null }
const keyOf = ({ space, root }: Folder) => `index_read_here:${space}:${realOf(root)}`;
/** The vault below the folder a run reads (`github.com/<owner>/<repo>/ψ/…`), when the name begins with the project: that name says where the page is, and needs no list. */
export const vaultOfRow = (sourceFile: string, project: string): string | null => (sourceFile.toLowerCase().startsWith(`${project.toLowerCase()}/`) ? sourceFile.slice(0, project.length) : null);
export const isOfAnother = (project: string | null | undefined, { own }: Folder): project is string => !!project && project.toLowerCase() !== own;
/** Of the whole id: a caller may choose one that ends like a section of somebody else's note. */
const markOf = (id: string): string => Bun.hash(id).toString(36);

function read(sqlite: Database, key: string): Set<string> {
  const row = sqlite.query('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | null;
  try { const list: unknown = JSON.parse(row?.value ?? '[]'); return new Set(Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []); } catch { return new Set(); }
}

/** Did a run of this folder make the row with this id? */
export function madeHere(sqlite: Database, folder: Folder): (id: string) => boolean {
  const known = read(sqlite, keyOf(folder));
  return (id) => known.has(markOf(id));
}

/** `documents`: what a run of this folder stored, or found as it was. `whole`: it read all there is, so what it did not see is not of here any more. */
export function noteMadeHere(sqlite: Database, folder: Folder, documents: OracleDocument[], whole: boolean): void {
  const key = keyOf(folder), known = read(sqlite, key), theirs = documents.filter(({ project, source_file: file }) => isOfAnother(project, folder) && vaultOfRow(file, project) === null);
  const now = new Set([...whole ? [] : known, ...theirs.map(({ id }) => markOf(id))]);
  if (now.size === known.size && [...now].every((mark) => known.has(mark))) return;
  sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(key, JSON.stringify([...now]), Date.now());
}
