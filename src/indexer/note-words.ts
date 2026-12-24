/**
 * The words that speak for a private note, where nothing but the words says that somebody's file or row is a copy of it.
 *
 * - Only a note that was stored before the private spaces had folders of their own (private-since.ts) has copies that say nothing of
 *   themselves. What a tool of a private space writes since lies in that space's folder and names the space in its head, and so does every
 *   copy of it. So a private note that quotes somebody's file takes nothing from him, whenever he wrote or edited it. The time is the row's
 *   `created_at`: on a row a tool stored for a file only the server sets it.
 * - A caller can give the row of a note other words (PATCH /api/doc, PUT /api/learn). No file changes, so these are nobody's proof. The
 *   door keeps the hash of the words the row was stored with: the first one for good, no text, and it goes with the note
 *   (remove-documents.ts). A copy that has the first words is known by it, also when the note's file is gone.
 */
import type { Database } from 'bun:sqlite';
import { REPO_ROOT } from '../config.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { ftsContentIn } from '../search/fts-lookup.ts';
import { textHash } from './note-text.ts';
import { privateSince } from './private-since.ts';

/** With the note's id behind it: one row of the settings table for each private note whose words a caller changed. */
export const FIRST_WORDS = 'private_first_words:';

/** The words of a stored row, without the line of long forms an index run adds. */
export function storedText(sqlite: Database, id: string): string | null {
  const content = (sqlite.query(ftsContentIn(1)).get(id) as { content: string | null } | null)?.content;
  return content == null ? null : withoutExpansions(content);
}

/** A database kept the words before it kept the text (Thai was cut into words with spaces), so spacing does not count. */
export const hashOfWords = (text: string) => textHash(text.normalize('NFC').replace(/[\s\u200b]+/g, ''));

/** Two hashes of a text: as textHash makes it, and without spacing. Null: no words. */
export type Words = [exact: string, squeezed: string] | null;
const wordsOf = (text: string | null): Words => (text?.trim() ? [textHash(text), hashOfWords(text)] : null);

/** For the door that is about to give this note the words of a caller: what a private note has until then is kept. Only the first call counts. */
export function keepFirstWords(sqlite: Database, id: string): void {
  const row = sqlite.query('SELECT tenant_id AS space FROM oracle_documents WHERE id = ?').get(id) as { space: string | null } | null;
  if (!row?.space || !isPrivateSpace(row.space)) return;
  sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO NOTHING').run(FIRST_WORDS + id, JSON.stringify(wordsOf(storedText(sqlite, id))), Date.now());
}

/** What was kept for this note; undefined: no caller ever changed its words. */
function kept(sqlite: Database, id: string): Words | undefined {
  let row: { value: string } | null;
  try { row = sqlite.query('SELECT value FROM settings WHERE key = ?').get(FIRST_WORDS + id) as { value: string } | null; } catch (error) {
    if (/no such table/i.test(String(error))) return undefined; // not a server's database
    throw error;
  }
  return row ? JSON.parse(row.value) as Words : undefined;
}

/** The words this row was stored with, as hashes. `text`: what it has now, for a caller that knows it. */
export function firstWords(sqlite: Database, id: string, text?: string | null): Words {
  const first = kept(sqlite, id);
  return first === undefined ? wordsOf(text === undefined ? storedText(sqlite, id) : text) : first;
}

/** The same as text. Null: it has none, or a caller changed them, and then only the hashes are left. */
export const firstText = (sqlite: Database, id: string): string | null => (kept(sqlite, id) === undefined ? storedText(sqlite, id) : null);

/** With the id of a row behind it that is open to its callers: what one of them made of it. */
export const CHANGED_ROW = 'private_changed_row:';
/** What a row is judged by, as hashes, no text. `place`: its name and its project. `row`: these and its words. */
interface State { row: string; name: string; place: string }
/** `spaces`: those that were private when he changed it. */
interface Kept { now: State; /** Before any caller changed it. */ first: State; spaces: string[] }

function stateOf(sqlite: Database, id: string): State | null {
  const row = sqlite.query('SELECT source_file, project FROM oracle_documents WHERE id = ?').get(id) as { source_file: string; project: string | null } | null;
  if (!row) return null;
  const place = textHash(JSON.stringify([row.source_file, row.project]));
  return { name: textHash(row.source_file), place, row: textHash(place + hashOfWords(storedText(sqlite, id) ?? '')) };
}

/** What was kept of the rows that still are as a caller left them. */
function changedRows(sqlite: Database, only: string | null = null): Map<string, Kept> {
  let rows: Array<{ id: string; value: string }> = [];
  try { rows = sqlite.query('SELECT substr(key, ?1 + 1) AS id, value FROM settings WHERE substr(key, 1, ?1) = ?2 AND (?3 IS NULL OR key = ?2 || ?3)').all(CHANGED_ROW.length, CHANGED_ROW, only) as typeof rows; } catch (error) { if (!/no such table/i.test(String(error))) throw error; } // not a server's database
  return new Map(rows.map(({ id, value }) => [id, JSON.parse(value) as Kept] as const).filter(([id, { now }]) => stateOf(sqlite, id)?.row === now.row));
}

/**
 * For a door that gives a row other words, another name or another project: `change` does it. A closed row answers no caller, so this one was open, and what he writes into
 * it is his, like a note he posts: it closes the row to nobody. That holds for the row as he left it, until a run stores it anew, and only for the spaces that were private then.
 */
export function changedByCaller<T>(sqlite: Database, id: string, change: () => T): T {
  const space = (sqlite.query('SELECT tenant_id AS space FROM oracle_documents WHERE id = ?').get(id) as { space: string | null } | null)?.space;
  if (!privateSpaces().size || isPrivateSpace(space ?? 'default')) return change();
  const before = stateOf(sqlite, id), first = changedRows(sqlite, id).get(id)?.first ?? before, out = change(), now = stateOf(sqlite, id);
  if (!now || !first) return out;
  if (now.row === first.row) sqlite.query('DELETE FROM settings WHERE key = ?').run(CHANGED_ROW + id); // as it was
  else sqlite.query('INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = ?2, updated_at = ?3').run(CHANGED_ROW + id, JSON.stringify({ now, first, spaces: [...privateSpaces()].sort() } satisfies Kept), Date.now());
  return out;
}

export interface ByCallers {
  /** The row is as a caller left it. */
  isChanged: (id: string) => boolean;
  /** The same, and the space was private then: no note of that space closes it. '': one of them, nobody knows which. */
  wrote: (id: string, space: string) => boolean;
  /** The name is one he gave it. */
  named: (id: string) => boolean;
  /** That, or the project is: the file there is not the one the row was made of. */
  moved: (id: string) => boolean;
}
export function byCallers(sqlite: Database): ByCallers {
  const spaces = [...privateSpaces()], rows = spaces.length ? changedRows(sqlite) : new Map<string, Kept>(), other = (id: string, what: keyof State) => { const it = rows.get(id); return !!it && it.now[what] !== it.first[what]; };
  return { isChanged: (id) => rows.has(id), wrote: (id, space) => { const it = rows.get(id); return !!it && (space ? [space] : spaces).every((one) => it.spaces.includes(one)); }, named: (id) => other(id, 'name'), moved: (id) => other(id, 'place') };
}

/** Was a note stored before the private spaces had folders of their own? Nobody knows when that was: then every one was. */
export function storedBefore(sqlite: Database, root = REPO_ROOT): (createdAt: number) => boolean {
  const since = privateSince(sqlite, root);
  return (createdAt) => since === null || createdAt < since.at;
}
