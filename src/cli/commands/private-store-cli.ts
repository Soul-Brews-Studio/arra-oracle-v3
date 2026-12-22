/**
 * `private-store status|fill|move-old-rows|undo-move|backup|restore` (#3436): for a person, on the server's machine, with the
 * server's environment and the space's token. Dry run unless --apply. No route and no MCP tool calls it. The output is
 * counts, collection names and the space id; never a note id, a text, a title or a path.
 */
import '@/db/sqlite-runtime.ts';
import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import { errorForLog } from '@/util/log-text.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { VectorStoreUnavailable } from '@/vector/store-unavailable.ts';
import { COMMANDS, parseArgs, type Args } from '../private-store/args.ts';
import { openAudit } from '../private-store/audit.ts';
import { backup, type BackupHooks } from '../private-store/backup.ts';
import { checkToken, makeWithin, needSwitchedOn, readToken, Refused, type Context, type Log } from '../private-store/context.ts';
import { fill } from '../private-store/fill.ts';
import { moveOldRows, type MoveHooks } from '../private-store/move.ts';
import { openReadOnly } from '../private-store/read-db.ts';
import { restore } from '../private-store/restore.ts';
import { status } from '../private-store/status.ts';
import { undoMove } from '../private-store/undo.ts';

export interface PrivateStoreIo { log?: Log; fail?: Log; home?: string; hooks?: MoveHooks & BackupHooks }

const RUN: Record<Args['command'], (context: Context, hooks: MoveHooks & BackupHooks) => Promise<number>> = {
  status, fill, 'move-old-rows': moveOldRows, 'undo-move': undoMove, backup, restore,
};
/** These open the space's own store; the move commands open the shared one. */
const OWN_STORE = new Set<Args['command']>(['status', 'fill', 'backup', 'restore']);

/** Our own sentences as they are; of any other error only what errorForLog keeps, as it may quote a note. */
function why(error: unknown): string {
  if (error instanceof Refused || error instanceof VectorStoreUnavailable) return error.message;
  if (String((error as { code?: unknown } | null)?.code).startsWith('SQLITE_BUSY')) return 'a database stayed locked by another process (the server?): run it again';
  return errorForLog(error);
}

export async function privateStoreCommand(argv: string[], io: PrivateStoreIo = {}): Promise<number> {
  const { log = (line) => console.log(line), fail = (line) => console.error(line), home = process.env.HOME?.trim() || os.homedir(), hooks = {} } = io;
  const wantsApply = argv.includes('--apply');
  let args: Args | null = null, context: Context | null = null, started = false;
  const audit = () => openAudit(home, COMMANDS.find((name) => name === argv[0]) ?? null, args?.space ?? null);
  let write: ReturnType<typeof openAudit> | null = null;
  const signals = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;
  const stops = Object.entries(signals).map(([name, code]) => [name, () => {
    if (started) try { write!('finished', { result: `stopped by ${name}`, counts: context?.counts }); } catch { /* the started line stands alone */ }
    process.exit(code);
  }] as const);
  for (const [name, stop] of stops) process.on(name, stop);
  // No housekeeping in the background: a command closes its stores at once, and LanceDB crashes when one closes mid-cleanup.
  const cleanupGap = process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS;
  process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS = '0';
  let sqlite: Database | null = null;
  try {
    args = parseArgs(argv);
    write = audit();
    const token = readToken(args);
    checkToken(args.space, token);
    if (OWN_STORE.has(args.command)) needSwitchedOn(args.space);

    const { DB_PATH } = await import('@/config.ts');
    const dbPath = process.env.ORACLE_DB_PATH?.trim() || DB_PATH;
    const { assertNotProductionDb, realProductionDataDir } = await import('@/db/production-db-guard.ts');
    assertNotProductionDb(dbPath, realProductionDataDir());
    if (!fs.existsSync(dbPath)) throw new Refused('the database was not found: run this with the server\'s environment');
    if (args.apply) sqlite = (await import('@/db/index.ts')).sqlite;
    else sqlite = openReadOnly(dbPath, Database);
    context = { args, space: args.space, token, sqlite, log, within: makeWithin(args.space, token), counts: {} };
    if (args.apply) { write('started'); started = true; }
    const code = await RUN[args.command](context, hooks);
    if (started) write('finished', { result: code === 0 ? 'done' : 'not complete', counts: context.counts });
    return code;
  } catch (error) {
    // A mistyped command is our own usage text and is not repeated in the audit file.
    const reason = args ? why(error) : (error as Error).message;
    fail(wantsApply ? `refused or stopped: ${reason}` : reason);
    if (wantsApply) {
      try { (write ?? audit())(started ? 'finished' : 'refused', { result: args ? reason : 'the arguments are not complete or not known', counts: context?.counts }); }
      catch { fail('the audit file could not be written'); }
    }
    return 1;
  } finally {
    if (args && !args.apply) sqlite?.close();
    await closeLanceStores();
    if (cleanupGap === undefined) delete process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS; else process.env.ORACLE_LANCE_CLEANUP_INTERVAL_MS = cleanupGap;
    for (const [name, stop] of stops) process.off(name, stop);
  }
}
