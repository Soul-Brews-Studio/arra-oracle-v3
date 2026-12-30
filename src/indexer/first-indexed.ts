/**
 * Files that nothing but index runs, or the place they lie in, speaks for. In this order:
 *
 * 1. WHERE it lies (middleware/private-ground.ts). In a private space's folder or project it is that space's, whoever had it in an
 *    index first: what others have of it is closed and counted. An old run for the default space read such files too.
 * 2. In nobody's ground: which space had it in its index FIRST (a row keeps its place). The private one, or it cannot be said: closed
 *    and counted. Another one: that space's own and open, listed by name for the owner to look at before anything is moved. This is
 *    about rows from before: a private space's run makes no new one there, it leaves the file to the default space (`openNotesOfOthers`).
 *
 * Only a row that is true to its file counts for the order (true-to-file.ts); a private space's row is believed as it is. That a row
 * reads `oracle_learn` is no sign: a run copies it out of the head of the file. The learn log is one, when the row is true to its file.
 * A page in the folder of a project may have the name of a file in the notes root: its rows are of the page (row-source.ts), also when a caller gave one other words since (note-words.ts).
 */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { hasTable } from '../cli/notes/distilled.ts';
import { folded, sameFile } from '../cli/notes/spellings.ts';
import type { TraceRef } from '../cli/notes/traces.ts';
import { groundReader } from '../middleware/private-ground.ts';
import { privateSpaces } from '../middleware/private-spaces.ts';
import { canonicalSpaceId } from '../middleware/space-id.ts';
import { DEFAULT_TENANT_ID } from '../middleware/tenant.ts';
import { traceWrote } from './file-evidence.ts';
import { givenPaths, plainPlace } from './given-back.ts';
import { isIndexCopy, writesNoFile, type IdRow } from './index-copy.ts';
import { byCallers } from './note-words.ts';
import { fileReader, projectPlaces } from './row-source.ts';
import { trueToFile } from './true-to-file.ts';

type Row = IdRow & { at: number; project: string | null };
interface Ask { root: string; vaultRoot?: string | null; traces: Map<string, TraceRef[]> }
export interface FirstIndexed { file: string; space: string; /** What other spaces have of it. */ rows: string[]; /** Closed, though the default space has the older row: nothing proves that row (any more). A person may give it back. */ unproved?: boolean;
  /** Rule 3: the rows of private tools that name it. A file given back is so against these rows, not against one that comes later. */ tools?: string[] }
const IN_VAULT = /(?:^|\/)ψ\//;
const spaceOf = (row: IdRow) => canonicalSpaceId(row.tenant_id ?? 'default');
const isOpen = (space: string) => !privateSpaces().has(space);
const wrote = (row: IdRow) => !writesNoFile(row) && !isIndexCopy(row);

/** A person gave the file back (given-back.ts). */
const givenBack = (sqlite: Database, o: Ask) => { const given = givenPaths(sqlite); return (file: string) => given.size > 0 && [o.root, o.vaultRoot].some((dir) => dir && given.has(plainPlace(dir, file) ?? '')); };

/** A row that only has the name of the file: a caller gave it that name or its project, or other words, and there is a page of that name in the folder of its project (note-words.ts). It says nothing of the file, and the file closes it to nobody. */
function namesakes(sqlite: Database, o: Ask, elsewhere: (row: Row) => unknown): (row: Row, theirs: string[]) => boolean {
  const callers = byCallers(sqlite), isGiven = givenBack(sqlite, o);
  return (row, theirs) => theirs.every((space) => callers.wrote(row.id, space)) && (callers.moved(row.id) || elsewhere(row) !== null) && !isGiven(row.source_file);
}

/** What is known of one file, each asked once. */
function witnesses(sqlite: Database, o: Ask) {
  const on = sqlite.query('SELECT rowid AS at, id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE source_file = ? ORDER BY rowid');
  const log = hasTable(sqlite, 'learn_log') ? sqlite.query("SELECT 1 FROM learn_log WHERE document_id = ? AND lower(COALESCE(tenant_id, 'default')) = ?") : null;
  const places = (file: string) => [o.root, o.vaultRoot].flatMap((dir) => (dir ? [path.resolve(dir, file)] : [])), trueTo = trueToFile(sqlite, places), { elsewhere, has } = fileReader(sqlite, [o.root, o.vaultRoot], projectPlaces(o.root));
  // What a run made of a page in the folder of a project is of that page, unless the file here has the same words; when the page was edited since, it is not certain, and the row proves nothing.
  // A tool writes its file here.
  const ofPage = (row: Row) => (isIndexCopy(row) && !places(row.source_file).some((at) => has(at, row)) ? elsewhere(row) : null), isTrue = (row: Row) => ofPage(row) === null && trueTo(row);
  return {
    rowsOn: (file: string) => (on.all(file) as Row[]).filter((row) => !writesNoFile(row) && ofPage(row) !== 'sure'),
    there: (file: string) => places(file).some((at) => fs.existsSync(at)),
    isTrue,
    isNamesake: namesakes(sqlite, o, elsewhere),
    learned: (row: Row) => log !== null && log.get(row.id, spaceOf(row)) !== null && isTrue(row),
    /** A trace of an open space wrote it: the file repeats its question. That a trace names the file is not enough. */
    openTrace: (file: string) => (o.traces.get(file) ?? []).some((trace) => isOpen(trace.space) && places(file).some((at) => traceWrote(at, trace.query) === true)),
  };
}

/** 1: files in a private space's ground that other spaces have rows of. Private whatever those rows say, or the file: a person moves what is his out of there. */
export function onPrivateGround(sqlite: Database, o: Ask): FirstIndexed[] {
  if (privateSpaces().size === 0) return [];
  const groundOf = groundReader([o.root, o.vaultRoot]), out = new Map<string, FirstIndexed>();
  const grounds = new Map<string, string | undefined>();
  for (const row of sqlite.query("SELECT id, source_file, tenant_id, created_by FROM oracle_documents WHERE instr(source_file, 'ψ/') > 0").iterate() as Iterable<IdRow>) {
    const file = row.source_file;
    if (!IN_VAULT.test(file) || writesNoFile(row)) continue;
    if (!grounds.has(file)) grounds.set(file, groundOf(file));
    const space = grounds.get(file);
    if (!space || space === spaceOf(row)) continue;
    const known = out.get(file);
    if (known) known.rows.push(row.id); else out.set(file, { file, space, rows: [row.id] });
  }
  return [...out.values()];
}

/** 2: files in nobody's ground that index runs read for a private space. `open`: another space had them first. */
export function indexedByRuns(sqlite: Database, o: Ask): { closed: FirstIndexed[]; open: FirstIndexed[] } {
  const spaces = [...privateSpaces()], closed: FirstIndexed[] = [], open: FirstIndexed[] = [];
  if (!spaces.length) return { closed, open };
  const files = sqlite.query(`SELECT DISTINCT source_file AS f FROM oracle_documents WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')}) AND instr(source_file, 'ψ/') > 0`).all(...spaces) as Array<{ f: string }>;
  const { rowsOn, there, isTrue, isNamesake, learned, openTrace } = witnesses(sqlite, o), groundOf = groundReader([o.root, o.vaultRoot]);
  for (const { f: file } of files) {
    if (!IN_VAULT.test(file) || groundOf(file) || (o.traces.get(file) ?? []).some((trace) => !isOpen(trace.space)) || openTrace(file)) continue;
    const all = rowsOn(file), theirs = all.filter((row) => !isOpen(spaceOf(row))), rows = all.filter((row) => !isNamesake(row, theirs.map(spaceOf))), others = rows.filter((row) => isOpen(spaceOf(row)));
    if (!theirs.length || theirs.some(wrote) || others.some(learned)) continue; // a tool wrote it: other rules know whose it is
    const before = others.find((row) => row.at < theirs[0]!.at && isTrue(row));
    if (before) open.push({ file, space: spaceOf(before), rows: theirs.map((row) => row.id) });
    else if (others.length || there(file)) closed.push({ file, space: spaceOf(theirs[0]!), rows: rows.filter((row) => spaceOf(row) !== spaceOf(theirs[0]!)).map((row) => row.id), unproved: others.some((row) => spaceOf(row) === DEFAULT_TENANT_ID && row.at < theirs[0]!.at) });
  }
  return { closed, open };
}

/**
 * 3: files in nobody's ground that a tool of a private space stored a row for, and other spaces have rows of. Nothing those rows say proves
 * them: the words of an edited private note can be learned, a run makes a true hash for any file it reads, and the id in the head can be
 * copied by one. What the server itself notes about who wrote a file is to be asked here, when there is such a note.
 */
export function namedByPrivateTools(sqlite: Database, o: Ask): FirstIndexed[] {
  const spaces = [...privateSpaces()], theirs = new Map<string, Array<{ id: string; at: number; name: string; space: string }>>(), out = new Map<string, FirstIndexed>();
  if (!spaces.length) return [];
  for (const row of sqlite.query(`SELECT rowid AS at, id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE lower(tenant_id) IN (${spaces.map(() => '?').join(',')}) AND instr(source_file, 'ψ/') > 0`).all(...spaces) as Row[]) {
    if (wrote(row)) theirs.set(folded(row.source_file), [...theirs.get(folded(row.source_file)) ?? [], { id: row.id, at: row.at, name: row.source_file, space: spaceOf(row) }]);
  }
  if (!theirs.size) return [];
  const groundOf = groundReader([o.root, o.vaultRoot]), places = (file: string) => [o.root, o.vaultRoot].flatMap((dir) => (dir ? [path.resolve(dir, file)] : [])).filter((at) => fs.existsSync(at));
  const { elsewhere } = fileReader(sqlite, [o.root, o.vaultRoot], projectPlaces(o.root)), isNamesake = namesakes(sqlite, o, elsewhere);
  for (const row of sqlite.query("SELECT rowid AS at, id, source_file, tenant_id, created_by, project FROM oracle_documents WHERE instr(source_file, 'ψ/') > 0").iterate() as Iterable<Row>) {
    const file = row.source_file, on = theirs.get(folded(file));
    if (!on || !isOpen(spaceOf(row)) || writesNoFile(row)) continue;
    if (elsewhere(row) === 'sure') continue;
    const at = places(file), by = at.length ? on.filter(({ name }) => name === file || at.some((one) => places(name).some((two) => sameFile(one, two)))) : [];
    if (!by.length || groundOf(file) || isNamesake(row, by.map(({ space }) => space))) continue;
    const known = out.get(file) ?? { file, space: (by.find(({ name }) => name === file) ?? by[0]!).space, rows: [], unproved: false, tools: by.map(({ id }) => id).sort() };
    if (spaceOf(row) === DEFAULT_TENANT_ID && by.every((one) => row.at < one.at)) known.unproved = true;
    known.rows.push(row.id); out.set(file, known);
  }
  return [...out.values()];
}

/**
 * Of these files, the ones an index run for the private space `me` leaves out. In nobody's ground it reads only what it has a row or a trace on
 * already. The rest is `nobodys`: a file a person puts there says nothing of itself, and whichever run came first would have it. The default
 * space's takes it, so a private space gets a new note through its own folder or a tool. Of what is left, `theirs` are the ones another space's
 * tool or trace wrote, or that it had first.
 */
export function openNotesOfOthers(sqlite: Database, files: Iterable<string>, me: string, o: Ask): { theirs: Set<string>; nobodys: Set<string> } {
  const { rowsOn, isTrue, learned, openTrace } = witnesses(sqlite, o), groundOf = groundReader([o.root, o.vaultRoot]), isGiven = givenBack(sqlite, o), theirs = new Set<string>(), nobodys = new Set<string>();
  for (const file of files) {
    if (!IN_VAULT.test(file) || groundOf(file)) continue;
    const rows = rowsOn(file), mine = rows.filter((row) => spaceOf(row) === me);
    if (mine.some(wrote) || (o.traces.get(file) ?? []).some((trace) => trace.space === me)) continue;
    if (!mine.length) { nobodys.add(file); continue; }
    if (isGiven(file) && rows.some((row) => spaceOf(row) === DEFAULT_TENANT_ID && row.at < mine[0]!.at)) { theirs.add(file); continue; }
    if (openTrace(file) || rows.some((row) => isOpen(spaceOf(row)) && (learned(row) || (row.at < mine[0]!.at && isTrue(row))))) theirs.add(file);
  }
  return { theirs, nobodys };
}
