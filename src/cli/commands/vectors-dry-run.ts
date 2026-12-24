/**
 * A purge-private dry run must write nothing into the data dir (#3383). Connecting a local store creates it when it
 * is missing (an empty vectors.db, a lancedb dir) and records the embedder identity next to it. So a dry run skips a
 * local model whose store does not exist yet (it cannot hold private vectors) and records identities in a temp file.
 */
import { Database as Sqlite, constants } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { scratchDir } from '@/cli/scratch-dir.ts';

type Preset = { adapter?: string; dataPath?: string };
const LOCAL = new Set(['lancedb', 'sqlite-vec']);

/** Where a local preset's store lives, as the factory resolves it; null for a remote adapter. */
export function localStorePath(preset: Preset, defaults: { sqliteVec: string; lancedb: string }, env = process.env): string | null {
  const adapter = preset.adapter || 'lancedb';
  if (!LOCAL.has(adapter)) return null;
  return preset.dataPath?.trim() || env.ORACLE_VECTOR_DB_PATH?.trim() || (adapter === 'sqlite-vec' ? defaults.sqliteVec : defaults.lancedb);
}

/** The models a dry run may open, and the keys it skips because their local store does not exist. */
export function dryRunModels<T extends Preset>(models: Record<string, T>, defaults: { sqliteVec: string; lancedb: string }, env = process.env) {
  const kept: Record<string, T> = {};
  const skipped: string[] = [];
  for (const [key, preset] of Object.entries(models)) {
    const where = localStorePath(preset, defaults, env);
    if (where !== null && !fs.existsSync(where)) skipped.push(key); else kept[key] = preset;
  }
  return { kept, skipped };
}

/** Send identity writes of this process to a temp file, never next to the store. The caller takes the temp dir away. */
export function isolateIdentityWrites(env = process.env) {
  const scratch = scratchDir('arra-purge-dry-');
  env.ORACLE_VECTOR_IDENTITY_PATH = path.join(scratch.dir, 'identity.json');
  return scratch;
}

/**
 * A program that was killed while it wrote a database without a WAL leaves a `-journal`, and the file beside it is half the old one, half the new one. Only an
 * open for writing plays the journal back. A read-only one fails on it, and `immutable=1` does not see it and calls the file damaged.
 */
export function playBack(file: string): void {
  const db = new Sqlite(file, { readwrite: true });
  try { db.exec('PRAGMA busy_timeout = 5000'); db.query('SELECT count(*) FROM sqlite_master').get(); } finally { db.close(); }
}

/**
 * Open a database for a dry run without touching it or its sidecar files. A plain read-only open of a WAL database creates or
 * rewrites oracle.db-shm / -wal. `immutable=1` writes nothing but also ignores the WAL and a journal, so when one of them is there and not
 * empty the dry run reads a copy (with it) made in `scratch` instead, which sees the same rows and leaves the original alone. `scratch` as a
 * function is asked only then.
 */
export function openDryRunDb<D>(dbPath: string, scratch: string | (() => string), Database: new (file: string, opts: { readonly: true } | number) => D): D {
  const beside = ['-wal', '-journal'].filter((end) => (fs.statSync(dbPath + end, { throwIfNoEntry: false })?.size ?? 0) > 0);
  if (beside.length) {
    const copy = path.join(typeof scratch === 'string' ? scratch : scratch(), 'oracle-copy.db');
    for (const end of ['', ...beside]) fs.copyFileSync(dbPath + end, copy + end);
    if (beside.includes('-journal')) playBack(copy);
    return new Database(copy, { readonly: true });
  }
  const uri = encodeURI(path.resolve(dbPath)).replace(/[?#]/g, (c) => encodeURIComponent(c));
  // the flag says that this is an address: the SQLite in bun on Linux takes it for a file name without it
  return new Database(`file:${uri}?immutable=1`, constants.SQLITE_OPEN_READONLY | constants.SQLITE_OPEN_URI);
}

/** Look into a database, without touching it or what lies beside it. */
export function lookInto<T>(file: string, use: (db: Sqlite) => T): T {
  const copies: Array<ReturnType<typeof scratchDir>> = [];
  let db: Sqlite | null = null;
  try {
    db = openDryRunDb(file, () => { copies.push(scratchDir('arra-look-')); return copies[0]!.dir; }, Sqlite);
    return use(db);
  } finally { db?.close(); for (const copy of copies) copy.away(); }
}
