/**
 * `notes clean|empty-space|remove|strip-snippets|reclaim` (#3456): take notes, or what is left of them, out of the database.
 * Run by a person on the server's machine; no route and no MCP tool calls it. Dry run by default, and a dry run writes nothing
 * into the data dir. The output is counts, table names and space names only.
 */
import '@/db/sqlite-runtime.ts';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseNotesArgs, type NotesArgs } from '../notes/args.ts';
import { refuseBackup } from '../notes/backup-check.ts';
import { cleanGoneNotes } from '../notes/clean.ts';
import { countRows, goneNotes, printCounts, theseNotes, total, type Log, type TableCount } from '../notes/counts.ts';
import { reclaim } from '../notes/reclaim.ts';
import { notesOfSpace, removeNotes, sortIds, successorsLost } from '../notes/remove.ts';
import { countSnippets, stripSnippets } from '../notes/snippets.ts';
import { printVectors, vectorsLeft } from '../notes/vectors-left.ts';
import { openDryRunDb } from './vectors-dry-run.ts';

/** One command's work: what it counts, what the backup must hold, how it changes the database. */
interface Job { count(sqlite: Database): TableCount[]; holds(sqlite: Database): number; run(sqlite: Database): Promise<void>; about?(): void }

export async function notesCommand(args: string[], log: Log = (line) => console.log(line), fail: Log = (line) => console.error(line)): Promise<number> {
  let parsed: NotesArgs;
  try { parsed = parseNotesArgs(args); } catch (error) { fail(error instanceof Error ? error.message : String(error)); return 1; }
  const { assertNotProductionDb } = await import('@/db/production-db-guard.ts');
  const { DB_PATH, ORACLE_DATA_DIR } = await import('@/config.ts');
  const dbPath = assertNotProductionDb(parsed.dataDir ? path.join(path.resolve(parsed.dataDir), 'oracle.db') : DB_PATH, ORACLE_DATA_DIR);
  if (!fs.existsSync(dbPath)) { fail(`database not found: ${dbPath}`); return 1; }

  const scratch = parsed.apply ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'arra-notes-dry-'));
  const cleanup = () => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }); };
  const stop = () => { cleanup(); process.exit(130); };
  if (scratch) { process.on('SIGINT', stop); process.on('SIGTERM', stop); }
  let sqlite: Database | null = null;
  try {
    sqlite = scratch ? openDryRunDb(dbPath, scratch, Database) : new Database(dbPath, { readwrite: true });
    if (!scratch) sqlite.run('PRAGMA busy_timeout = 5000');
    if (parsed.command === 'reclaim') return reclaim({ sqlite, dbPath, apply: parsed.apply, log });
    const job = jobFor(parsed, sqlite, log, fail);
    if (!job) return 1;
    const before = job.count(sqlite);
    printCounts(parsed.apply ? 'before:' : 'would be removed or changed:', before, log);
    job.about?.();
    if (!parsed.apply) { log('dry run: nothing changed. Re-run with --apply --backup <file>.'); return 0; }
    if (total(before) === 0) { log('nothing to do'); return 0; }
    const refused = refuseBackup({ backup: path.resolve(parsed.backup!), dbPath, live: sqlite, holds: job.holds });
    if (refused) { fail(`refused, nothing changed: ${refused}`); return 1; }
    log('backup checked');
    await job.run(sqlite);
    const after = job.count(sqlite);
    printCounts('left after the run:', after, log);
    log('the removed text stays in the file\'s free pages until "notes reclaim"');
    return total(after) === 0 ? 0 : 1;
  } finally {
    sqlite?.close();
    cleanup();
    process.off('SIGINT', stop); process.off('SIGTERM', stop);
  }
}

function jobFor(args: NotesArgs, sqlite: Database, log: Log, fail: Log): Job | null {
  if (args.command === 'clean') {
    const pick = goneNotes();
    const count = (db: Database) => countRows(db, pick);
    return { count, holds: (db) => total(count(db)), run: (db) => cleanGoneNotes(db), about: () => printVectors(vectorsLeft(sqlite, pick), 0, log) };
  }
  if (args.command === 'strip-snippets') {
    const count = (db: Database) => countSnippets(db).withText;
    return { count, holds: (db) => total(count(db)), run: (db) => stripSnippets(db), about: () => {
      const { unreadable } = countSnippets(sqlite);
      if (unreadable > 0) log(`${unreadable} search_log row(s) hold something that is not a list of results; they are left alone`);
    } };
  }
  const space = args.space!;
  let ids = notesOfSpace(sqlite, space);
  if (ids === null) { fail(`no space "${space}" in this database`); return null; }
  if (args.command === 'remove') {
    const sorted = sortIds(sqlite, args.ids, space);
    if (sorted.elsewhere > 0) { fail(`refused: ${sorted.elsewhere} of these notes are in another space than "${space}"`); return null; }
    if (sorted.unknown > 0) log(`${sorted.unknown} of these ids have no note`);
    ids = sorted.mine;
  }
  const chosen = ids, pick = theseNotes(chosen);
  log(`space "${space}": ${chosen.length} note(s)`);
  return {
    count: (db) => countRows(db, pick),
    holds: (db) => (db.query('SELECT COUNT(*) AS n FROM oracle_documents WHERE id IN (SELECT value FROM json_each(?))').get(JSON.stringify(chosen)) as { n: number }).n,
    run: (db) => removeNotes(db, chosen),
    about: () => {
      const lost = successorsLost(sqlite, chosen);
      if (lost.copies > 0) log(`${lost.copies} note(s) marked as copies of these go live again`);
      if (lost.replaced > 0) log(`${lost.replaced} older note(s) replaced by these stay marked as replaced by a note that is gone`);
      printVectors(vectorsLeft(sqlite, pick), lost.copies, log);
      log('a note whose file is still in a vault comes back with the next index run');
    },
  };
}
