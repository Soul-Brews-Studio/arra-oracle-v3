/** What each deleting `notes` command counts, needs in its backup, says, and does (#3456). */
import type { Database } from 'bun:sqlite';
import type { NotesArgs } from './args.ts';
import type { BackupCheck } from './backup-check.ts';
import { cleanGoneNotes } from './clean.ts';
import { countRows, goneNotes, theseNotes, total, type Log, type Picker, type TableCount } from './counts.ts';
import { printFilesLeft } from './files-left.ts';
import { countMapCache, dropMapCache } from './map-cache.ts';
import { linkRefusal } from './links.ts';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { notesOfSpace, otherSpellings, removeNotes, sortIds, successorsLost } from './remove.ts';
import { countSnippets, stripSnippets } from './snippets.ts';
import { printVectors, vectorsLeft } from './vectors-left.ts';

export interface Job {
  count(): TableCount[];
  /** What is left once it ran; more than count() when notes came in meanwhile. */
  left?(): TableCount[];
  log?: BackupCheck['log'];
  /** Takes the note hashes of the backup: the run deletes only what still matches them. */
  kept?: BackupCheck['kept'];
  /** How much of what goes this database holds; asked of the live one and of the backup. */
  holds(sqlite: Database): number;
  run(): Promise<void>;
  about(): void;
}
export interface JobInput { args: NotesArgs; sqlite: Database; dbPath: string; log: Log }

/** A string is why the command is refused. */
export function jobFor({ args, sqlite, dbPath, log }: JobInput): Job | string {
  const withCache = (pick: Picker) => [...countRows(sqlite, pick, args.command !== 'clean'), ...countMapCache(sqlite, dbPath, pick, args.space)];
  const aboutCache = (pick: Picker) => {
    if (countMapCache(sqlite, dbPath, pick, args.space).length === 0) return;
    log('map cache: the server builds a removed file again when the map is next asked for. A build already under way in a');
    log('  running server can still write old entries: a dry run of "notes clean" some minutes later shows whether one did');
  };
  if (args.command === 'clean') {
    const pick = goneNotes();
    return {
      count: () => withCache(pick),
      log: { table: 'learn_log', column: 'pattern_preview' },
      holds: (db) => total(countRows(db, pick)),
      run: async () => { await cleanGoneNotes(sqlite); dropMapCache(sqlite, dbPath, pick, log); },
      about: () => {
        const marked = (sqlite.query('SELECT COUNT(*) AS n FROM oracle_documents copy WHERE superseded_reason = ? AND NOT EXISTS (SELECT 1 FROM oracle_documents live WHERE live.id = copy.superseded_by)').get(DUP_REASON) as { n: number }).n;
        if (marked > 0) log(`${marked} note(s) are marked as copies of a note that is gone, so vector runs skip them; this command leaves the mark. An index run that writes such a note again corrects it`);
        printVectors(vectorsLeft(sqlite, pick), 0, log);
        aboutCache(pick);
      },
    };
  }
  if (args.command === 'strip-snippets') {
    return {
      count: () => countSnippets(sqlite).withText,
      log: { table: 'search_log', column: 'results' },
      holds: (db) => total(countSnippets(db).withText),
      run: () => stripSnippets(sqlite),
      about: () => {
        const { unreadable } = countSnippets(sqlite);
        if (unreadable > 0) log(`${unreadable} search_log row(s) hold something that is not a list of results; they are left alone`);
      },
    };
  }
  const space = args.space!;
  let ids = notesOfSpace(sqlite, space);
  for (const other of otherSpellings(sqlite, space)) log(`space "${other.space}" is another spelling and holds ${other.notes} note(s); it is not touched`);
  if (ids === null) return `no space "${space}" in this database`;
  if (args.command === 'remove') {
    const sorted = sortIds(sqlite, args.ids, space);
    if (sorted.elsewhere > 0) return `${sorted.elsewhere} of these notes are in another space than "${space}"`;
    if (sorted.unknown > 0) log(`${sorted.unknown} of these ids have no note`);
    ids = sorted.mine;
  }
  const chosen = ids, listed = new Set(ids), pick = theseNotes(chosen);
  const refused = linkRefusal(sqlite, chosen);
  if (refused) return refused;
  let backupHashes = new Map<string, bigint>(), changed = 0;
  log(`space "${space}": ${chosen.length} note(s)`);
  return {
    count: () => withCache(pick),
    left: () => {
      const rows = withCache(pick);
      if (changed > 0) rows.push({ table: 'oracle_documents (changed during the run, left in place)', space, rows: changed });
      const late = args.command === 'empty-space' ? notesOfSpace(sqlite, space)?.filter((id) => !listed.has(id)).length ?? 0 : 0;
      if (late > 0) rows.push({ table: 'oracle_documents (written during the run)', space, rows: late });
      return rows;
    },
    log: { table: 'learn_log', column: 'pattern_preview' },
    kept: (hashes) => { backupHashes = hashes; },
    holds: (db) => (db.query('SELECT COUNT(*) AS n FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))').get(JSON.stringify(chosen)) as { n: number }).n,
    run: async () => {
      changed = (await removeNotes(sqlite, space, chosen, { kept: backupHashes })).changed;
      if (changed > 0) log(`${changed} note(s) were changed during the run and are left as they are: to remove them, take a new backup and run again`);
      dropMapCache(sqlite, dbPath, pick, log, space);
    },
    about: () => {
      const lost = successorsLost(sqlite, chosen);
      if (lost.copies > 0) log(`${lost.copies} note(s) marked as copies of these go live again`);
      if (lost.replaced > 0) log(`${lost.replaced} older note(s) replaced by these stay marked as replaced by a note that is gone`);
      printVectors(vectorsLeft(sqlite, pick), lost.copies, log);
      const earlier = vectorsLeft(sqlite, goneNotes());
      if (earlier.nextRun + earlier.rebuildOnly > 0) log(`  and ${earlier.nextRun + earlier.rebuildOnly} vector(s) recorded for notes that are gone already`);
      const snippets = total(countSnippets(sqlite).withText);
      if (snippets > 0) log(`${snippets} search_log row(s) still hold the first words of notes; this command does not clear them: notes strip-snippets`);
      aboutCache(pick);
      printFilesLeft(sqlite, chosen, log);
    },
  };
}
