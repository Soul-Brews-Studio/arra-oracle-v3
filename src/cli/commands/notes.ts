/**
 * `notes clean|empty-space|remove|strip-snippets|reclaim` (#3456): take notes, or what is left of them, out of the database.
 * Run by a person on the server's machine; no route and no MCP tool calls it. Dry run by default, and a dry run writes nothing
 * into the data dir. The output is counts, table names and space names only. Every --apply leaves its lines in the audit file
 * (src/cli/notes/audit.ts), a refused one too; when the "started" line cannot be written, nothing is changed.
 */
import '@/db/sqlite-runtime.ts';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COMMANDS, parseNotesArgs, type NotesArgs } from '../notes/args.ts';
import { openAudit, type Audit } from '../notes/audit.ts';
import { refuseBackup } from '../notes/backup-check.ts';
import { printCounts, total, type Log } from '../notes/counts.ts';
import { jobFor } from '../notes/jobs.ts';
import { diskHasRoom, printFreePages, sizes, vacuum } from '../notes/reclaim.ts';
import { openDryRunDb } from './vectors-dry-run.ts';

export interface NotesIo { log?: Log; fail?: Log; home?: string }
interface Run { args: NotesArgs; sqlite: Database; dbPath: string; log: Log; refuse(why: string): number; audit: Audit }

export async function notesCommand(argv: string[], io: NotesIo = {}): Promise<number> {
  const { log = (line) => console.log(line), fail = (line) => console.error(line), home = process.env.HOME?.trim() || os.homedir() } = io;
  const wantsApply = argv.includes('--apply');
  const facts = { command: COMMANDS.find((name) => name === argv[0]) ?? null, space: null as string | null, dataDir: null as string | null, backup: null as string | null };
  const audit = openAudit(home, facts);
  const refuse = (why: string, recorded = why) => {
    fail(wantsApply ? `refused, nothing changed: ${why}` : why);
    if (wantsApply) try { audit.refused(recorded); } catch { fail('the audit file could not be written'); }
    return 1;
  };
  let args: NotesArgs;
  // What was typed may hold note ids, so the audit line of a mistyped command does not repeat it.
  try { args = parseNotesArgs(argv); } catch (error) { return refuse(error instanceof Error ? error.message : String(error), 'the arguments are not complete or not known'); }
  facts.space = args.space ?? null;
  facts.backup = args.backup ? path.resolve(args.backup) : null;

  const { assertNotProductionDb } = await import('@/db/production-db-guard.ts');
  const { DB_PATH, ORACLE_DATA_DIR } = await import('@/config.ts');
  const dbPath = assertNotProductionDb(args.dataDir ? path.join(path.resolve(args.dataDir), 'oracle.db') : DB_PATH, ORACLE_DATA_DIR);
  facts.dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dbPath)) return refuse(`database not found: ${dbPath}`);

  const scratch = args.apply ? null : fs.mkdtempSync(path.join(os.tmpdir(), 'arra-notes-dry-'));
  const cleanup = () => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }); };
  const stop = () => { cleanup(); process.exit(130); };
  if (scratch) { process.on('SIGINT', stop); process.on('SIGTERM', stop); }
  let sqlite: Database | null = null;
  try {
    sqlite = scratch ? openDryRunDb(dbPath, scratch, Database) : new Database(dbPath, { readwrite: true });
    if (!scratch) sqlite.run('PRAGMA busy_timeout = 5000');
    const run: Run = { args, sqlite, dbPath, log, refuse, audit };
    return args.command === 'reclaim' ? await reclaim(run) : await change(run);
  } finally {
    sqlite?.close();
    cleanup();
    process.off('SIGINT', stop); process.off('SIGTERM', stop);
  }
}

/** The "started" line, the work, the "finished" line. `work` returns its result; 'done' is the only good one. */
async function recorded({ refuse, audit, log }: Run, before: unknown, now: () => unknown, work: () => Promise<string>): Promise<number> {
  try { audit.started(before); } catch { return refuse('the audit file cannot be written'); }
  let result: string;
  // The kind of error only: its message may quote the database.
  try { result = await work(); } catch (error) { result = `failed: ${(error as { code?: string }).code ?? (error as Error).name}`; }
  let after: unknown = null;
  try { after = now(); } catch { /* the result says that it failed */ }
  log(`result: ${result}`);
  try { audit.finished(before, after, result); } catch { log('the last line could not be written to the audit file'); return 1; }
  return result === 'done' ? 0 : 1;
}

async function change(run: Run): Promise<number> {
  const { args, sqlite, dbPath, log, refuse, audit } = run;
  const job = jobFor(run);
  if (typeof job === 'string') return refuse(job);
  const before = job.count();
  printCounts(args.apply ? 'before:' : 'would be removed or changed:', before, log);
  job.about();
  if (!args.apply) {
    if (args.command === 'clean' || args.command === 'strip-snippets') printFreePages(sqlite, log);
    log('dry run: nothing changed. Re-run with --apply --backup <export dir>.');
    return 0;
  }
  const refused = refuseBackup({ backup: path.resolve(args.backup!), dbPath, live: sqlite, holds: job.holds });
  if (refused) return refuse(refused);
  log('backup checked');
  if (total(before) === 0) {
    log('nothing to do');
    try { audit.finished(before, before, 'nothing to do'); } catch { log('the audit file could not be written'); return 1; }
    return 0;
  }
  return recorded(run, before, () => job.count(), async () => {
    await job.run();
    const after = job.count();
    printCounts('left after the run:', after, log);
    log('the removed text stays in the file\'s free pages until "notes reclaim"');
    return total(after) === 0 ? 'done' : 'some rows are left';
  });
}

async function reclaim(run: Run): Promise<number> {
  const { args, sqlite, log, refuse } = run;
  printFreePages(sqlite, log);
  if (!diskHasRoom(run)) return refuse('not enough free disk');
  log('the server must be stopped for this step');
  if (!args.apply) { log('dry run: nothing changed. Re-run with --apply after stopping the server.'); return 0; }
  return recorded(run, sizes(sqlite), () => sizes(sqlite), async () => {
    const result = vacuum(sqlite);
    if (result === 'done') printFreePages(sqlite, log);
    return result;
  });
}
