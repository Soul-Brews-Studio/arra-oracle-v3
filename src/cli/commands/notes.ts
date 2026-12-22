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
import { DRY_COPY, printLeftCopies } from '../notes/left-copies.ts';
import { resolveDataDir } from '@/config/data-dir.ts';
import { openDryRunDb } from './vectors-dry-run.ts';

export interface NotesIo { log?: Log; fail?: Log; home?: string }
interface Run { args: NotesArgs; sqlite: Database; dbPath: string; log: Log; refuse(why: string): number; audit: Audit; ending: Ending }
/** Set while an --apply is between its two audit lines: writes the second one when a signal ends the run. */
interface Ending { stopped?: (signal: string) => void; begun?: true }
/** The kind of an error only: its message may quote the database. */
const kindOf = (error: unknown) => (error as { code?: string }).code ?? (error as Error).name;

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
  // Loading the config creates the default data dir, so not when another one is named.
  const at = args.dataDir ? { file: path.join(path.resolve(args.dataDir), 'oracle.db'), dir: resolveDataDir({ env: process.env, home }).dir }
    : await import('@/config.ts').then((config) => ({ file: config.DB_PATH, dir: config.ORACLE_DATA_DIR }));
  let dbPath: string;
  try { dbPath = assertNotProductionDb(at.file, at.dir); } catch (error) { return refuse((error as Error).message, 'the production database guard'); }
  facts.dataDir = path.dirname(dbPath);
  if (!fs.existsSync(dbPath)) return refuse(`database not found: ${dbPath}`);

  printLeftCopies(log);
  // The copy a dry run reads must not outlive it, also when the terminal is closed. A stopped --apply ends its audit entry.
  const signals = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;
  const ending: Ending = {};
  let scratch: string | null = null;
  const cleanup = () => { if (scratch) fs.rmSync(scratch, { recursive: true, force: true }); };
  const stops = Object.entries(signals).map(([name, code]) => [name, () => { cleanup(); ending.stopped?.(name); process.exit(code); }] as const);
  for (const [name, stop] of stops) process.on(name, stop);
  let sqlite: Database | null = null;
  try {
    if (!args.apply) scratch = fs.mkdtempSync(path.join(os.tmpdir(), DRY_COPY));
    sqlite = scratch ? openDryRunDb(dbPath, scratch, Database) : new Database(dbPath, { readwrite: true });
    if (args.apply) sqlite.run('PRAGMA busy_timeout = 5000');
    const run: Run = { args, sqlite, dbPath, log, refuse, audit, ending };
    return args.command === 'reclaim' ? await reclaim(run) : await change(run);
  } catch (error) {
    if (ending.begun) throw error; // recorded() wrote its lines; "nothing changed" would not be true
    return refuse(`unexpected error (${kindOf(error)})`);
  } finally {
    sqlite?.close();
    cleanup();
    for (const [name, stop] of stops) process.off(name, stop);
  }
}

/** The "started" line, the work, the "finished" line. `work` returns its result; 'done' is the only good one. */
async function recorded({ refuse, audit, log, ending }: Run, before: unknown, now: () => unknown, work: () => Promise<string>): Promise<number> {
  try { audit.started(before); } catch { return refuse('the audit file cannot be written'); }
  ending.begun = true;
  ending.stopped = (signal) => { try { audit.finished(before, null, `stopped by ${signal}`); } catch { /* the started line stands alone */ } };
  let result: string;
  try { result = await work(); } catch (error) { result = `failed: ${kindOf(error)}`; }
  ending.stopped = undefined;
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
  const refused = refuseBackup({ backup: path.resolve(args.backup!), dbPath, live: sqlite, holds: job.holds, log: job.log });
  if (refused) return refuse(refused);
  log('backup checked');
  if (total(before) === 0) {
    log('nothing to do');
    try { audit.finished(before, before, 'nothing to do'); } catch { log('the audit file could not be written'); return 1; }
    return 0;
  }
  const left = () => (job.left ?? job.count)();
  return recorded(run, before, left, async () => {
    await job.run();
    const after = left();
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
