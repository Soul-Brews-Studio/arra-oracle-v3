/**
 * Is a row a note a tool stored, or a copy an index run made of a note's file? `created_by` alone does not say: an index
 * run copies the file's `ingested_by` line into it, so a copy of a learned note reads `oracle_learn`; `source_kind` is
 * `file` on both. What a copy cannot hide is its id: the note's id, or the file's name, with a section or chunk number.
 * A hub's files and a mined folder are read by runs too, and their rows name the writer the file names: the path says it.
 */
import { NAMED_BY_CALLER, NAMED_BY_OWNER } from '../server/indexed-source.ts';
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import { REPO_ROOT } from '../config.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { idInFile } from './file-evidence.ts';

export interface IdRow { id: string; source_file: string; tenant_id: string | null; created_by: string | null }

/** An index run stored the row (or an old one, before the column was filled), not the tool that wrote the note. */
export const byIndexRun = (createdBy: string | null) => createdBy === null || createdBy === 'indexer' || createdBy === 'retro_indexer';
const NOTE_NAME = /(?:^|\/)ψ\/memory\/(?:.*\/)?([^/]+)\.md$/;

/** The ids core gives the note of this file: `learning_<name>`, `<name>`, and the path form of a project's memory. */
export function noteIdsOf(sourceFile: string): string[] {
  const name = NOTE_NAME.exec(sourceFile)?.[1];
  return name ? [`learning_${name}`, name, `learning_${sourceFile.replace(/\.md$/, '')}`] : [];
}

/** The id without the `<space>:` a named space's index run puts before it, else null. */
const unprefixed = (row: IdRow) => {
  const prefix = `${(row.tenant_id ?? '').toLowerCase()}:`;
  return prefix !== ':' && row.id.toLowerCase().startsWith(prefix) ? row.id.slice(prefix.length) : null;
};

/** `<base>_<n>`, `<base>__chunk_<n>` or `<base>_<n>__chunk_<n>`. */
export const isPartOf = (id: string, base: string) => id.startsWith(base) && /^(?=.)(_\d+)?(__chunk_\d+)?$/.test(id.slice(base.length));

/** The ids a run gives what it reads outside the learnings. No tool gives a note such an id by itself, and the file of one that got it by somebody's choice lies among the learnings. */
const OF_AN_AREA = /^(?:(?:retro|resonance|distillation|security_corpus)_|learning_(?:psi_inbox|psi_learn|vault_extra)_)/, LEARNINGS = /(?:^|\/)memory\/learnings\//;

/**
 * The id is in the head of a file of this name, and no row has it (any more): may a run have given the rows of the file their ids from it? Only among the learnings (parser.ts), and not when it looks like
 * the id of such a row itself: that is in no head unless somebody chose it, and a run took his note out for a copy.
 */
export const isBaseOf = (id: string, sourceFile: string): boolean => LEARNINGS.test(sourceFile) && !noteIdsOf(sourceFile).some((base) => isPartOf(id, base));

/** What a hub sync or `arra mine` stores a file's row under. */
const READ_ELSEWHERE = /^(?:hub:|mine\/)/;

/** A run made this row from a file it read. `noteIds`: ids of notes known to be stored for that file (a chosen id). */
export function isIndexCopy(row: IdRow, noteIds: readonly string[] = []): boolean {
  if (byIndexRun(row.created_by) || row.created_by === 'mine' || READ_ELSEWHERE.test(row.source_file) || unprefixed(row) !== null) return true;
  if (OF_AN_AREA.test(row.id) && !LEARNINGS.test(row.source_file) && !writesNoFile(row)) return true;
  return [...noteIdsOf(row.source_file), ...noteIds].some((base) => isPartOf(row.id, base));
}

/** `mine` or a hub's sync made the row: no caller can bring one to such a name, and its page does not lie in the notes. */
export const readElsewhere = (row: IdRow): boolean => !writesNoFile(row) && READ_ELSEWHERE.test(row.source_file);

/**
 * A run gave the row the name it has now. Only a learning can be brought to another one (PUT /api/learn/:id): its id is then not one a run makes of that name, and
 * no caller chooses the id of a run's row. It says nothing of the row's words: those can be changed.
 */
export function underItsName(sqlite: Database, row: IdRow): boolean {
  if (writesNoFile(row)) return false;
  if (readElsewhere(row)) return true;
  if (!byIndexRun(row.created_by)) return false;
  const type = (sqlite.query('SELECT type FROM oracle_documents WHERE id = ?').get(row.id) as { type: string } | null)?.type, id = unprefixed(row) ?? row.id;
  return type !== 'learning' || noteIdsOf(row.source_file).some((base) => isPartOf(id, base));
}

/** The row holds the id core gives the note of its file. */
export const isNoteOfItsFile = (row: IdRow) => noteIdsOf(row.source_file).slice(0, 2).includes(row.id);

/** POST /api/doc stores a row under a path the caller names and writes no file: such a row does not say whose a file is. */
export const writesNoFile = ({ created_by }: Pick<IdRow, 'created_by'>) => created_by === NAMED_BY_CALLER || created_by === NAMED_BY_OWNER;

/**
 * A note stored under an id of its own choice (a plugin's) has it in the head of its file, with who wrote it. An index run of another
 * space gives its sections `<that id>_<n>` and copies the writer: such a row looks like a tool's, but it is a part of the private note.
 * An id alone does not say so: a private space may have taken `idea` before somebody stored his own note `idea_1` (hasOwnId).
 */
export function partOfPrivateNote(sqlite: Database): (row: IdRow) => boolean {
  if (privateSpaces().size === 0) return () => false;
  const owner = sqlite.query('SELECT tenant_id AS space FROM oracle_documents WHERE id = ?');
  let vault: string | null | undefined;
  return (row) => {
    const whole = row.id.replace(/__chunk_\d+$/, '');
    return [whole, whole.replace(/_\d+$/, '')].some((id) => {
      const space = id === row.id ? null : (owner.get(id) as { space: string | null } | null)?.space;
      return !!space && isPrivateSpace(space) && canonicalSpaceId(space) !== canonicalSpaceId(row.tenant_id ?? 'default') && !hasOwnId(row, id, [REPO_ROOT, vault ??= vaultOf(sqlite)]);
    });
  };
}

/** No part of the note `id`, whatever the row's id looks like: no index run makes such a row (a plugin's item without a file, a document somebody posted), or the head of its file names another note, and the row is that one or a part of it. */
function hasOwnId(row: IdRow, id: string, roots: Array<string | null>): boolean {
  if (writesNoFile(row) || !/(?:^|\/)ψ\//.test(row.source_file)) return true;
  const said = roots.map((root) => root && idInFile(path.resolve(root, row.source_file))).find(Boolean);
  return !!said && said !== id && (said === row.id || isPartOf(row.id, said));
}

/** The ids core and the index runs make out of a file's name. */
const OF_A_NAME = /^(?:learning|retro|resonance|distillation|security_corpus)_|^\d{4}-\d{2}-\d{2}/;
/**
 * A private space chose this id for a note: would rows of somebody else's file look like parts of that note? Then an index run's row
 * (`learning_<name>_<n>`, `<id in the head>_<n>`) would be closed to its owner. A shape a run makes itself is refused, whether the file is there yet or not.
 */
export function idOfOthersFile(sqlite: Database, id: string, space: string): boolean {
  const me = canonicalSpaceId(space);
  if (!isPrivateSpace(me)) return false;
  if (OF_A_NAME.test(id) || id.includes(':entity:')) return true; // `<note>:entity:<key>` is the name of a vector: what takes the private note out would take that too
  const whole = id.replace(/__chunk_\d+$/, ''), whose = whole === id ? null : sqlite.query("SELECT lower(COALESCE(tenant_id, 'default')) AS space FROM oracle_documents WHERE id = ?").get(whole) as { space: string } | null;
  if (whose && whose.space !== me) return true; // a chunk of a note that is there
  const parts = sqlite.query("SELECT id FROM oracle_documents WHERE id >= ?1 || '_' AND id < ?1 || '`' AND lower(COALESCE(tenant_id, 'default')) <> ?2").all(id, me) as Array<{ id: string }>;
  return parts.some((row) => isPartOf(row.id, id));
}
