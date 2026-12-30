/**
 * What replaced a note is written into the note's own file as well (note-head.ts), so an index built from the files alone knows it
 * (src/indexer/replaced-notes.ts reads it). Asked by the doors where a person or a tool sets or takes away the mark. What an index run, the
 * search for duplicates or the orphan check marks by itself they find again by themselves: that is in no file.
 *
 * The row is written first and counts in any case. The answer says when its file was not marked: there is none, it is not this note's own, it
 * holds more than this note, it cannot be written, or the caller is not the owner and shows no token of the space.
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '@/config.ts';
import { isIndexCopy, isNoteOfItsFile, isPartOf, writesNoFile, type IdRow } from '@/indexer/index-copy.ts';
import { readHead, replacedLines, setHeadLines, type Replaced } from '@/indexer/note-head.ts';
import { trueToFile } from '@/indexer/true-to-file.ts';
import { whoseFile } from '@/indexer/whose-file.ts';
import { canonicalSpaceId } from '@/middleware/space-id.ts';
import { DEFAULT_TENANT_ID, activeTenantId } from '@/middleware/tenant.ts';
import { mayWriteNoteFile } from '@/server/owner-write.ts';
import { editablePath, moveRefusal, writeAtomic } from '@/tiers/move.ts';
import { getVaultPsiRoot } from '@/vault/discovery.ts';

export interface FileMark { file_marked: boolean; /** Why not. */ file_note?: string }
type Marked = { by: string | null; at: number | null; reason: string | null };
const not = (file_note: string): FileMark => ({ file_marked: false, file_note });

/** Why a note was replaced is a sentence: it is shown beside the note and stands in the head of its file. */
const MAX_REASON = 2000;
/** What a door answers to a longer one, before it writes anything. */
export function reasonTooLong(reason: unknown): string | null {
  const length = typeof reason === 'string' ? reason.trim().length : 0;
  return length > MAX_REASON ? `The reason is ${length} characters long, and up to ${MAX_REASON} are taken: say it in a sentence, and put the rest into the new note.` : null;
}

/** Where notes are written: the server's own root, and the vault when there is one. */
function noteRoots(): string[] {
  const own = process.env.ORACLE_REPO_ROOT || REPO_ROOT;
  try { const vault = getVaultPsiRoot(); return 'path' in vault ? [own, vault.path] : [own]; } catch { return [own]; }
}

/** A name with `..` in it can lead out of the notes. */
const inPsi = (root: string, file: string) => path.relative(root, file).split(path.sep).includes('ψ');

/** Write what the row of this note says into its file. A row that says nothing takes the lines away. `request`: who asks, at an HTTP door. */
export function markFile(sqlite: Database, id: string, request?: Request): FileMark {
  const me = canonicalSpaceId(activeTenantId());
  const row = sqlite.query(`SELECT id, source_file, tenant_id, created_by, superseded_by AS "by", superseded_at AS "at", superseded_reason AS reason
    FROM oracle_documents WHERE id = ? AND tenant_id = ?`).get(id, me) as (IdRow & Marked) | null;
  const at = row && !writesNoFile(row) ? noteRoots().flatMap((root) => { const file = editablePath(root, row.source_file); return file && inPsi(root, file) ? [{ root, file }] : []; })[0] : undefined;
  if (!row || !at) return not('this document has no note file here');
  if (!mayWriteNoteFile(me, request)) return not('this stands in the database only: the file of a note is written for the owner of this server (the master token), or for a caller that shows the token of the note\'s space');
  const { root, file } = at;
  try {
    if (moveRefusal(sqlite, row.source_file, root)) return not('the file is not this space\'s');
    // An index run of a named space reads the shared notes too: such a row is a copy, and its mark is no word about the note.
    if (me !== DEFAULT_TENANT_ID && whoseFile(row.source_file, readHead(file)).space !== me && isIndexCopy(row)) return not('the note is the shared folder\'s');
    if (!isNoteOfItsFile(row) && !trueToFile(sqlite, () => [file])(row)) return not('the document only points at the file');
    if (!onlyNoteOf(sqlite, row, me)) return not('the file holds more than this note');

    const bytes = fs.readFileSync(file), text = bytes.toString('utf-8');
    if (!Buffer.from(text).equals(bytes)) return not('the file is not UTF-8 text');
    const mark: Replaced | null = row.by || row.at ? { by: row.by, at: row.at, reason: row.reason } : null;
    const marked = setHeadLines(text, replacedLines(mark));
    if (marked !== text) {
      if (!fs.readFileSync(file).equals(bytes)) return not('the file was changed meanwhile');
      writeAtomic(file, marked);
    }
    return { file_marked: true };
  } catch (error) {
    return not(`the file could not be written (${(error as { code?: string }).code ?? 'error'})`); // no path, no word of the note
  }
}

/** Is every row this space has on the file a part of this note (a section, a chunk, an index run's copy)? */
function onlyNoteOf(sqlite: Database, row: IdRow, me: string): boolean {
  const bare = (id: string) => (id.startsWith(`${me}:`) ? id.slice(me.length + 1) : id);
  const whole = bare(row.id).replace(/__chunk_\d+$/, '');
  return (sqlite.query('SELECT id FROM oracle_documents WHERE source_file = ? AND tenant_id = ?').all(row.source_file, me) as Array<{ id: string }>)
    .every(({ id }) => bare(id) === whole || isPartOf(bare(id), whole));
}
