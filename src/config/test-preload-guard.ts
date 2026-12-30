import os from 'node:os';
import { isInside } from '../db/production-db-guard.ts';

/**
 * bun reads only the bunfig.toml of the folder it is started in, so `bun test` from any other folder runs no preload: the test
 * then works with the data dir, notes folder, database and server of the shell (#3481; a live notes folder got over a thousand
 * made-up files that way). Code that resolves one of those calls this first. Outside `bun test` it does nothing.
 */
const TEST_FILE = /[._](test|spec)\.[cm]?[jt]sx?$/;

export function assertTestPreload(main: string | undefined = globalThis.Bun?.main): void {
  if (!main || !TEST_FILE.test(main) || (globalThis as unknown as Record<symbol, boolean>)[Symbol.for('arra.tests.preload')]) return;
  throw new Error(`bun test runs without the test preload (${main}): it would use the real data of this shell. Run it from the repo root.`);
}

/** Set by tests/preload-own-data-dir.ts. A child that a test starts with `{ ...process.env }` inherits it. */
export const PRELOAD_MARK = 'ARRA_TEST_PRELOAD';
const SERVERS = ['ORACLE_HTTP_URL', 'ORACLE_API', 'NEO_ARRA_API'];
const TEMP = ['/tmp', '/var/folders']; // besides os.tmpdir(): a child that is given no TMPDIR does not know a temp dir anywhere else

/**
 * The same for a program that a test starts: there the main file is the server or the CLI, but `bun test` has set NODE_ENV=test.
 * Without the mark no preload ran, so a server or a database outside the temp dir is the shell's own.
 */
export function assertTestTarget(dbPath?: string, env: Record<string, string | undefined> = process.env): void {
  if (env.NODE_ENV !== 'test' || env[PRELOAD_MARK]) return;
  const server = SERVERS.find((name) => env[name]?.trim());
  const outside = dbPath && dbPath !== ':memory:' && ![os.tmpdir(), ...TEMP].some((dir) => isInside(dir, dbPath));
  if (!server && !outside) return;
  throw new Error(`NODE_ENV=test without the test preload: ${server ?? dbPath} would be the real one of this shell. Run the test from the repo root.`);
}
