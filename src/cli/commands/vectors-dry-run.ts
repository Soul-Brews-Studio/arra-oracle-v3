/**
 * A purge-private dry run must write nothing into the data dir (#3383). Connecting a local store creates it when it
 * is missing (an empty vectors.db, a lancedb dir) and records the embedder identity next to it. So a dry run skips a
 * local model whose store does not exist yet (it cannot hold private vectors) and records identities in a temp file.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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

/** Send identity writes of this process to a temp file, never next to the store. Returns the temp dir; the caller removes it. */
export function isolateIdentityWrites(env = process.env): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'arra-purge-dry-'));
  env.ORACLE_VECTOR_IDENTITY_PATH = path.join(dir, 'identity.json');
  return dir;
}

type Opener<D> = new (file: string, opts: { readonly: true } | { readwrite: true }) => D;
const sizeOf = (file: string) => fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0;

/** Changes when the file itself was written or the -wal started over; a -wal that only grew does not. */
function stamp(dbPath: string): string {
  const main = fs.statSync(dbPath), head = Buffer.alloc(32);
  if (sizeOf(`${dbPath}-wal`) >= 32) { const fd = fs.openSync(`${dbPath}-wal`, 'r'); try { fs.readSync(fd, head, 0, 32, 0); } finally { fs.closeSync(fd); } }
  return `${main.size} ${main.mtimeMs} ${sizeOf(`${dbPath}-journal`)} ${head.toString('hex')}`;
}

/**
 * Open oracle.db for a dry run without touching its sidecar files. A plain read-only open of a WAL database creates or
 * rewrites oracle.db-shm / -wal. `immutable=1` writes nothing but also ignores the WAL and a rollback journal, so when a
 * non-empty one of those exists the dry run reads a copy made in `scratch` instead, which sees what SQLite would see and leaves
 * the original alone. With a journal the copy is first opened for writing: that is where SQLite rolls it back (#3456). A copy
 * made while the file was written is made again.
 */
export function openDryRunDb<D>(dbPath: string, scratch: string, Database: Opener<D>): D {
  if (sizeOf(`${dbPath}-wal`) === 0 && sizeOf(`${dbPath}-journal`) === 0) {
    const uri = encodeURI(path.resolve(dbPath)).replace(/[?#]/g, (c) => encodeURIComponent(c));
    return new Database(`file:${uri}?immutable=1`, { readonly: true });
  }
  const copy = path.join(scratch, 'oracle-copy.db');
  for (let tries = 1; ; tries++) {
    const before = stamp(dbPath);
    for (const side of ['', '-wal', '-journal']) {
      fs.rmSync(`${copy}${side}`, { force: true });
      if (side === '' || sizeOf(`${dbPath}${side}`) > 0) fs.copyFileSync(`${dbPath}${side}`, `${copy}${side}`);
    }
    fs.rmSync(`${copy}-shm`, { force: true });
    if (stamp(dbPath) === before) break;
    if (tries === 5) throw Object.assign(new Error('the database kept changing while it was copied: run again'), { code: 'KEPT_CHANGING' });
  }
  if (sizeOf(`${copy}-journal`) > 0) {
    const recovered = new Database(copy, { readwrite: true }) as unknown as { run(sql: string): unknown; close(): void };
    try { recovered.run('SELECT COUNT(*) FROM sqlite_master'); } finally { recovered.close(); }
  }
  return new Database(copy, { readonly: true });
}
