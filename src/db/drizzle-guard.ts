/**
 * Which database drizzle-kit may open (#3457). `push`, `migrate`, `pull` and `studio` open it, and `push` drops what it does not know.
 * So they get a scratch file: named in ORACLE_DB_PATH and inside the temp folder. A server's data can be anywhere (/srv, /data), and its
 * shell or .env may export ORACLE_DB_PATH, so a list of live places is not enough. A schema change
 * reaches the live database only as a reviewed migration, which the server applies when it starts (docs/DB-MIGRATIONS.md).
 * Relative imports only: drizzle-kit loads this file without the tsconfig aliases.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathFromDatabaseUrl, realLiveDataDirs } from '../config/data-dir.ts';

/** These read and write the migrations folder and open no database. Anything else, a new command too, is treated as a writer. */
const WITHOUT_DATABASE = new Set(['generate', 'check', 'up', 'drop', 'export']);

/** The file a path really means: symlinks followed, also when only a folder above it exists yet. Lower case, as macOS compares. */
function realFile(file: string): string {
  let head = path.resolve(file), tail = '';
  for (;;) {
    try { return path.join(fs.realpathSync(head), tail).toLowerCase(); } catch { /* does not exist yet */ }
    const up = path.dirname(head);
    if (up === head) return path.resolve(file).toLowerCase();
    tail = path.join(path.basename(head), tail);
    head = up;
  }
}
const inode = (file: string) => { try { const s = fs.statSync(file); return `${s.dev}:${s.ino}`; } catch { return null; } };

/** True for a file inside a live data dir, by any name: a symlink, another spelling, a hard link to its database. */
export function isLiveDatabase(file: string, liveDirs: string[] = realLiveDataDirs()): boolean {
  const real = realFile(file), own = inode(file);
  return liveDirs.some((dir) => real === realFile(dir) || real.startsWith(realFile(dir) + path.sep)
    || (own !== null && own === inode(path.join(dir, 'oracle.db'))));
}

/** True for a file really inside this machine's temp folder: the only place for a scratch database. */
function isScratch(file: string): boolean {
  return [os.tmpdir(), '/tmp'].some((dir) => realFile(file).startsWith(realFile(dir) + path.sep));
}

/** The database file for `drizzle-kit <command>`. Throws when the command could touch live data. */
export function drizzleDatabase(command: string | undefined, env: Record<string, string | undefined> = process.env, liveDirs?: string[]): string {
  const named = pathFromDatabaseUrl(env.ORACLE_DB_PATH);
  if (command && WITHOUT_DATABASE.has(command)) return named ? path.resolve(named) : ':memory:';
  const how = 'Name a scratch file: ORACLE_DB_PATH=$(mktemp -d)/oracle.db. The server applies migrations to its own database when it starts (docs/DB-MIGRATIONS.md).';
  if (!named) throw new Error(`drizzle-kit ${command ?? ''} refused: ORACLE_DB_PATH is not set. ${how}`);
  if (isLiveDatabase(named, liveDirs)) throw new Error(`drizzle-kit ${command ?? ''} refused: ORACLE_DB_PATH is this machine's live data. ${how}`);
  if (!isScratch(named)) throw new Error(`drizzle-kit ${command ?? ''} refused: ORACLE_DB_PATH is not in the temp folder. ${how}`);
  return path.resolve(named);
}
