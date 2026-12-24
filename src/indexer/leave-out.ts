/**
 * The first step of an index run after the files are read: notes of other spaces are left out, all of them, before the run
 * decides what changed (an unchanged or adopted chunk is not written, so nothing later would ask about it). What earlier
 * runs copied from a private space's note is taken out here, also in append mode.
 *
 * In the notes root a page with words of a private note is left out as well: the files there are looked through whenever the list of closed notes is made, so it
 * is counted. Anywhere else its owner would only miss it. There its rows are closed first and stored then (`closeWords`): nobody reads them, they are counted,
 * and an edit reaches them.
 */
import type { Database } from 'bun:sqlite';
import path from 'node:path';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { dropMap3dDisk } from '../db/map3d-disk.ts';
import type * as schema from '../db/schema.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { isPrivateSpace, privateSpaces } from '../middleware/private-spaces.ts';
import type { OracleDocument } from '../types.ts';
import { REPO_ROOT } from '../config.ts';
import { withoutExpansions } from '../search/acronyms.ts';
import { vaultOf } from '../vault/vault-of.ts';
import { strayCopies, strayCopiesIn } from '../cli/notes/strays.ts';
import { tracesNaming } from '../cli/notes/traces.ts';
import { closedFiles, closeFirst, inNotesPlace, isNotesPlace, notesPsi, refreshClosed } from './closed-notes.ts';
import { isTextOf } from './file-evidence.ts';
import { forgetPrivateIds } from './forget-private-ids.ts';
import { isIndexCopy, writesNoFile, type IdRow } from './index-copy.ts';
import { openNotesOfOthers } from './first-indexed.ts';
import { freeOfPrivateIds } from './held-ids.ts';
import type { FoundRow } from './note-and-row.ts';
import { byCallers } from './note-words.ts';
import { psiOf } from './notes-place.ts';
import { filesOfOtherSpaces, type Said } from './other-space-notes.ts';
import { removeDocuments } from './remove-documents.ts';
import { fileReader } from './row-source.ts';
import { noteVectorsToRemove } from './vectors-to-remove.ts';
import { NOBODYS } from './whose-file.ts';

/**
 * The files an index run for this space leaves out. `between`: what the run changes after the notes are known and before what is closed is asked.
 * `said`: is filled with the files that say themselves that they are not this space's, and with those that say nothing and are left to the default
 * space, for the end of the run (left-for.ts).
 */
function leftOutBy(sqlite: Database, documents: OracleDocument[], tenantId: string, root: string, between: () => void, said?: Map<string, Said>): Set<string> {
  const me = canonicalSpaceId(tenantId), files = new Set(documents.map((doc) => doc.source_file));
  const theirs = filesOfOtherSpaces(sqlite, documents, tenantId, { root, said });
  if (privateSpaces().size === 0) return theirs;
  between();
  for (const file of closedFiles(sqlite, files, me, root, true)) theirs.add(file);
  if (!isPrivateSpace(tenantId)) return theirs;
  const open = openNotesOfOthers(sqlite, files, me, { root, traces: tracesNaming(sqlite) }), second = said ? secondCopies(sqlite, documents, me) : null;
  for (const file of open.nobodys) if (!theirs.has(file) && !second?.has(file)) said?.set(file, { whose: NOBODYS, kept: false });
  for (const file of [...open.theirs, ...open.nobodys]) theirs.add(file);
  return theirs;
}

/** Files with the id of a note the default space has from another one: two files, one id, one row (duplicate-ids.ts). It waits for no run. */
function secondCopies(sqlite: Database, documents: OracleDocument[], me: string): Set<string> {
  const held = sqlite.query("SELECT 1 FROM oracle_documents WHERE id = ? AND lower(COALESCE(tenant_id, 'default')) = 'default'");
  const bare = (id: string) => (id.startsWith(`${me}:`) ? id.slice(me.length + 1) : id).replace(/__chunk_\d+$/, '');
  return new Set(documents.filter(({ id }) => [bare(id), bare(id).replace(/_\d+$/, '')].some((one) => held.get(one))).map((doc) => doc.source_file));
}

export function leaveOutOthers(sqlite: Database, db: BunSQLiteDatabase<typeof schema>, documents: OracleDocument[], tenantId: string, root: string, said?: Map<string, Said>): OracleDocument[] {
  let removed = 0;
  const me = canonicalSpaceId(tenantId), psi = notesPsi(sqlite), theirs = leftOutBy(sqlite, documents, tenantId, root, () => {
    if (psi !== psiOf(REPO_ROOT)) return; // of a server with another notes root: what is a copy cannot be said without the files there
    removed = removeCopies(sqlite, db, documents, me, root);
    // A closed file is not certain: its rows stay as they are, and none is made of it. The page of a project is closed by its words alone, and those are asked below.
    if (removed || inNotesPlace(sqlite, root, documents.map((doc) => doc.source_file))) refreshClosed(sqlite);
  }, said);
  let own = documents.filter((doc) => !theirs.has(doc.source_file));
  freeOfPrivateIds(sqlite, own, tenantId);
  if (psiOf(root) !== psi) {
    for (const file of closeWords(sqlite, own, me, (file) => path.resolve(root, file))) theirs.add(file);
    own = own.filter((doc) => !theirs.has(doc.source_file));
  }
  if (theirs.size + removed === 0) return documents;
  console.log(`Left out ${theirs.size} note file(s) another space wrote or may have written${removed ? `; removed ${removed} copy row(s) an earlier run made of a private one` : ''}`);
  return own;
}

/**
 * Of the documents a run has read outside the notes root: the files that are a private note itself (`notes`), and the ids made of pages with words of one (`shut`).
 * `at`: where the file of a name lies.
 */
export function withPrivateWords(sqlite: Database, documents: OracleDocument[], me: string, at: (file: string) => string): { notes: Set<string>; shut: string[]; files: number } {
  if (privateSpaces().size === 0) return { notes: new Set(), shut: [], files: 0 };
  const held = sqlite.query('SELECT rowid AS at, tenant_id AS space FROM oracle_documents WHERE id = ?'), indexed_at = Date.now();
  const coming = documents.flatMap((doc): FoundRow[] => {
    const row = held.get(doc.id) as { at: number; space: string | null } | null;
    if (row && canonicalSpaceId(row.space ?? 'default') !== me) return []; // another space's: the run does not write it
    return [{ id: doc.id, source_file: doc.source_file, tenant_id: me, created_by: 'indexer', project: doc.project, indexed_at, at: row?.at ?? Infinity, text: withoutExpansions(doc.content), file: at(doc.source_file) }];
  });
  const { sure, unsure, along } = strayCopies(sqlite, { root: REPO_ROOT, vaultRoot: vaultOf(sqlite), traces: tracesNaming(sqlite), give: [], doubt: new Set() }, coming);
  const fileOf = new Map(coming.map((row) => [row.id, row.source_file])), notes = new Set(sure.flatMap(({ row }) => fileOf.get(row.id) ?? []));
  const shut = [...unsure.map(({ row }) => row.id), ...along].filter((id) => fileOf.has(id) && !notes.has(fileOf.get(id)!));
  return { notes, shut, files: new Set(shut.map((id) => fileOf.get(id))).size };
}

/** For an index run and `mine`: the rows with words of a private note go on the list of closed ones before they are stored. Answers the files that are such a note itself. */
export function closeWords(...asked: Parameters<typeof withPrivateWords>): Set<string> {
  const { notes, shut, files } = withPrivateWords(...asked);
  closeFirst(asked[0], shut);
  if (shut.length) console.log(`Closed to everybody: ${shut.length} row(s) of ${files} file(s) with words of a private note. The dry run of notes move-private-files counts them`);
  return notes;
}

function removeCopies(sqlite: Database, db: BunSQLiteDatabase<typeof schema>, documents: OracleDocument[], me: string, root: string): number {
  if (privateSpaces().size === 0) return 0;
  const on = sqlite.query('SELECT rowid AS at, id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE source_file = ?');
  const isTheirs = (at: string, ids: string[]) => { try { return isTextOf(sqlite, at, ids); } catch { return false; } };
  const spaceOf = (row: IdRow) => canonicalSpaceId(row.tenant_id ?? 'default');
  const found = new Set(strayCopiesIn(sqlite, root, me)), callers = byCallers(sqlite), { isAnothers } = fileReader(sqlite, [root], []); // under another name than the note's own
  if (isNotesPlace(sqlite, root)) for (const file of filesOfOtherSpaces(sqlite, documents, me, { root, onlyPrivate: true, asks: 'rows' })) { // no row goes for what somebody typed into a head
    const rows = on.all(file) as Array<IdRow & { at: number; project: string | null }>;
    const notes = rows.filter((row) => isPrivateSpace(spaceOf(row)) && spaceOf(row) !== me && !writesNoFile(row) && !isIndexCopy(row));
    const owners = new Set(notes.map(spaceOf)), ids = notes.map((row) => row.id); // a chosen id: the copies are named after it
    const since = isTheirs(path.resolve(root, file), ids) ? -1 : Math.min(...notes.map((row) => row.at)); // not certain: what was there before the note stays, closed
    // Its owner is known: the copies leave every other space. A trace's file, or one somebody wrote with the words of a note, has no row that says so: only the caller's own go, and none that is not of that file.
    // One that names a project may be all there is of a page there: it goes for its own words (strayCopiesIn), never for the name of a file here.
    for (const row of rows) if ((owners.size ? !owners.has(spaceOf(row)) && row.at > since : spaceOf(row) === me && !callers.wrote(row.id, '') && !isAnothers(path.resolve(root, file), row)) && isIndexCopy(row, ids) && !row.project) found.add(row.id);
  }
  const copies = [...found];
  if (copies.length === 0) return 0;
  sqlite.transaction(() => { noteVectorsToRemove(sqlite, copies); removeDocuments({ sqlite, db }, copies); forgetPrivateIds(sqlite, copies); }).immediate();
  dropMap3dDisk(sqlite.filename);
  return copies.length;
}
