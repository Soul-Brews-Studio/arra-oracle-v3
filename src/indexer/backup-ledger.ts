/**
 * Ledger of the backup files this indexer made, and the rotation that trusts only that ledger.
 *
 * Rotation used to delete the oldest files whose NAME matched oracle.db.backup-* / oracle.db.export-*, so a
 * hand-made safety copy (oracle.db.backup-2026-12-07-pre-hash-cleanup) and its -wal / -shm sidecars counted
 * as indexer backups and could be removed by a normal run. Now a file is removed only if it is listed here.
 *
 * The ledger is `<dbPath>.backups.json` next to the database: `{ version: 1, entries: [...] }`, one entry per
 * file, appended when the file is created, written to a temp name and renamed so a crash never leaves a
 * half-written ledger. A file that is not listed is never touched. A lost or unreadable ledger means nothing
 * is deleted and backups pile up, which is the safe way to fail.
 */

import fs from 'fs';
import path from 'path';

export type BackupKind = 'backup' | 'export-json' | 'export-csv';

export interface LedgerEntry {
  /** Base name, in the database's own directory. */
  file: string;
  kind: BackupKind;
  /** Creation time, epoch ms. */
  at: number;
}

const KINDS: BackupKind[] = ['backup', 'export-json', 'export-csv'];

export const DEFAULT_BACKUP_KEEP = 10;

export function ledgerPath(dbPath: string): string {
  return `${dbPath}.backups.json`;
}

/** ORACLE_BACKUP_KEEP: garbage means the default; 0 or negative means 1, so a run never empties the set. */
export function resolveBackupKeep(raw: string | undefined): number {
  if (raw === undefined) return DEFAULT_BACKUP_KEEP;
  const parsed = parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return DEFAULT_BACKUP_KEEP;
  return Math.max(1, parsed);
}

function isEntry(e: unknown): e is LedgerEntry {
  if (!e || typeof e !== 'object') return false;
  const x = e as Record<string, unknown>;
  return typeof x.file === 'string' && typeof x.at === 'number' && KINDS.includes(x.kind as BackupKind);
}

/** Entries in file order (oldest first). Missing, unreadable or malformed means no entries. */
export function readLedger(dbPath: string): LedgerEntry[] {
  let text: string;
  try {
    text = fs.readFileSync(ledgerPath(dbPath), 'utf8');
  } catch (e: any) {
    if (e?.code !== 'ENOENT') console.warn(`\u26a0\ufe0f Backup ledger unreadable, nothing will be rotated: ${e?.message ?? e}`);
    return [];
  }
  try {
    const parsed = JSON.parse(text);
    return Array.isArray(parsed?.entries) ? parsed.entries.filter(isEntry) : [];
  } catch (e) {
    console.warn(`\u26a0\ufe0f Backup ledger is not valid JSON, nothing will be rotated: ${e instanceof Error ? e.message : e}`);
    return [];
  }
}

/** Write the whole ledger atomically: temp name in the same directory, then rename. */
export function writeLedger(dbPath: string, entries: LedgerEntry[]): void {
  const target = ledgerPath(dbPath);
  const tmp = `${target}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, entries }, null, 2));
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* never created */ }
    throw e;
  }
}

/** Record a file this code just created. Never throws: a failed append only means that file is not rotated. */
export function recordBackup(dbPath: string, file: string, kind: BackupKind, at = Date.now()): void {
  try {
    writeLedger(dbPath, [...readLedger(dbPath), { file: path.basename(file), kind, at }]);
  } catch (e) {
    console.warn(`\u26a0\ufe0f Could not record ${path.basename(file)} in the backup ledger: ${e instanceof Error ? e.message : e}`);
  }
}

/** 'gone' = nothing at that path, 'file' = a regular file, 'other' = a link or directory (never ours to delete). */
function kindOnDisk(full: string): 'gone' | 'file' | 'other' {
  try {
    return fs.lstatSync(full).isFile() ? 'file' : 'other';
  } catch (e: any) {
    return e?.code === 'ENOENT' ? 'gone' : 'other';
  }
}

/**
 * Remove the oldest ledger files of each kind beyond `keep` (at least 1), oldest first by creation time.
 * Only files in the ledger, regular files, directly inside the database directory. Entries whose file is
 * already gone are dropped from the ledger without a word.
 */
export function rotateBackups(dbPath: string, keepRaw: number): void {
  const keep = Number.isFinite(keepRaw) ? Math.max(1, Math.floor(keepRaw)) : DEFAULT_BACKUP_KEEP;
  const dir = path.dirname(dbPath);
  const entries = readLedger(dbPath);
  const dropped = new Set<LedgerEntry>();

  for (const kind of KINDS) {
    const live: LedgerEntry[] = [];
    for (const entry of entries.filter((e) => e.kind === kind)) {
      if (entry.file !== path.basename(entry.file)) { dropped.add(entry); continue; } // not a plain name: never resolve it
      const state = kindOnDisk(path.join(dir, entry.file));
      if (state === 'gone') dropped.add(entry);
      else if (state === 'file') live.push(entry);
      else dropped.add(entry); // a link or directory under our name is not a file we made
    }
    // Array.prototype.sort is stable, so equal timestamps keep ledger (creation) order.
    live.sort((a, b) => a.at - b.at);
    for (const old of live.slice(0, Math.max(0, live.length - keep))) {
      try {
        fs.unlinkSync(path.join(dir, old.file));
        dropped.add(old);
        console.log(`\u{1f5d1}\ufe0f  Rotated old backup: ${old.file}`);
      } catch (e) {
        console.warn(`\u26a0\ufe0f Failed to delete ${old.file}: ${e instanceof Error ? e.message : e}`);
      }
    }
  }

  if (dropped.size > 0) {
    try {
      writeLedger(dbPath, entries.filter((e) => !dropped.has(e)));
    } catch (e) {
      console.warn(`\u26a0\ufe0f Could not update the backup ledger: ${e instanceof Error ? e.message : e}`);
    }
  }
}
