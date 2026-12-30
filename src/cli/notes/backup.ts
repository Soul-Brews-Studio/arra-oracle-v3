/** The backup a move makes before it changes anything, and its list: what `notes undo-move` puts back, and where. */
import type { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { integrityCheck } from '@/cli/data/copy-db.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { overridesPath } from '@/tiers/store.ts';
import { journalLengths, synced } from './journal.ts';
import { sha256File } from './private-files.ts';

export const LIST = 'backup.json';
/** `at`: in the backup. `from`: below the notes root, or below `base` when the file came out of a vault repo. */
export interface Saved { at: string; from: string; base?: string; sha256: string; /** Of the file itself: who may read it, and when it was changed (ms). Not in a backup of an older build. */ mode?: number; mtime?: number }
/** Written last: a backup without it was never finished. `lists`: tier lists, which the move rewrites. */
export interface BackupList { version: 1; /** When it was made. Not in a backup of an older build. */ at?: string; db: string; files: Saved[]; lists: Saved[]; /** Rows whose vectors the move removes. Not saved, because an index run makes them again from the rows. */ vectors: string[]; /** How long the journal of each space was: what comes after is of this move or a later one. Not in a backup of an older build. */ journal?: Record<string, number> }

export function writeBackup({ sqlite, root, backup, spaces, vectors }: { sqlite: Database; root: string; backup: string; spaces: string[]; vectors: string[] }, files: Array<{ base: string; from: string }>): void {
  if (fs.existsSync(backup) && fs.readdirSync(backup).length > 0) throw new Error('The backup folder is not empty: name a new one');
  const psi = fs.realpathSync(path.join(root, 'ψ'));
  fs.mkdirSync(backup, { recursive: true });
  fs.chmodSync(backup, 0o700); // it holds private text; a folder that was there keeps its mode otherwise
  if (`${fs.realpathSync(backup)}${path.sep}`.startsWith(psi + path.sep)) throw new Error('The backup folder may not lie in ψ');
  for (let dir = fs.realpathSync(backup); dir !== path.dirname(dir); dir = path.dirname(dir)) if (fs.existsSync(path.join(dir, '.git'))) throw new Error('The backup folder may not lie in a git repo: a later commit would take the private text along');
  const db = path.join(backup, 'oracle.db');
  sqlite.query('VACUUM INTO ?').run(db);
  const check = integrityCheck(db);
  if (check !== 'ok') throw new Error(`The backup of the database does not pass its check: ${check}`);

  const save = (file: string, at: string, from: string, base?: string): Saved | null => {
    if (!fs.existsSync(file)) return null; // an earlier run had it out of the shared folder already
    const to = path.join(backup, at);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    synced(to, fs.readFileSync(file), 'w');
    const sha256 = sha256File(to);
    if (sha256 !== sha256File(file)) throw new Error('A file in the backup does not match: nothing was moved');
    const { mode, mtimeMs } = fs.statSync(file);
    fs.chmodSync(to, mode & 0o700); // the backup is the owner's alone
    return { at, from, ...(base ? { base } : {}), sha256, mode: mode & 0o777, mtime: mtimeMs };
  };
  const list: BackupList = { version: 1, at: new Date().toISOString(), db: sha256File(db), files: [], lists: [], vectors, journal: journalLengths(root) };
  for (const { base, from } of files) {
    const saved = base === root ? save(path.resolve(root, from), `files/${from}`, from) : save(path.resolve(base, from), `vault-files/${from}`, from, base);
    if (saved) list.files.push(saved);
  }
  for (const space of [DEFAULT_TENANT_ID, ...spaces]) {
    const file = overridesPath(root, space);
    const saved = save(file, space === DEFAULT_TENANT_ID ? 'tier-overrides.json' : `tier-overrides/${space}.json`, path.relative(root, file).split(path.sep).join('/'));
    if (saved) list.lists.push(saved);
  }
  synced(path.join(backup, LIST), `${JSON.stringify(list, null, 2)}\n`, 'w');
}
