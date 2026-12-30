/** keep is at least 1: 0, negative or garbage never empties the set (keep=0 used to delete the backup just made). */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { DEFAULT_BACKUP_KEEP, resolveBackupKeep, rotateBackups } from '@/indexer/backup-ledger.ts';
import { backupDatabase } from '@/indexer/backup.ts';
import { ledgerFiles, makeDb, makeDir, names, seedLedgered } from './backup-harness.ts';

let ctx: ReturnType<typeof makeDir>;
beforeEach(() => { ctx = makeDir(); });
afterEach(() => ctx.cleanup());

test('ORACLE_BACKUP_KEEP: 0 and negatives clamp to 1, garbage and unset give the default, numbers pass through', () => {
  expect(resolveBackupKeep('0')).toBe(1);
  expect(resolveBackupKeep('-5')).toBe(1);
  expect(resolveBackupKeep('abc')).toBe(DEFAULT_BACKUP_KEEP);
  expect(resolveBackupKeep('')).toBe(DEFAULT_BACKUP_KEEP);
  expect(resolveBackupKeep(undefined)).toBe(DEFAULT_BACKUP_KEEP);
  expect(resolveBackupKeep('3')).toBe(3);
});

test('rotateBackups with keep 0 or NaN keeps the newest backup', () => {
  const { dbPath, dir } = ctx;
  seedLedgered(dbPath, 'oracle.db.backup-1', 'backup', 1);
  seedLedgered(dbPath, 'oracle.db.backup-2', 'backup', 2);
  rotateBackups(dbPath, 0);
  expect(ledgerFiles(dbPath)).toEqual(['oracle.db.backup-2']);
  rotateBackups(dbPath, Number.NaN);
  expect(names(dir)).toContain('oracle.db.backup-2');
});

test('a full run with ORACLE_BACKUP_KEEP=0 still leaves the backup it just made', () => {
  const { dbPath, dir } = ctx;
  const { sqlite, config } = makeDb(dbPath);
  const prior = process.env.ORACLE_BACKUP_KEEP;
  process.env.ORACLE_BACKUP_KEEP = '0';
  try {
    backupDatabase(sqlite, config);
  } finally {
    if (prior === undefined) delete process.env.ORACLE_BACKUP_KEEP; else process.env.ORACLE_BACKUP_KEEP = prior;
  }
  expect(names(dir).filter((f) => f.startsWith('oracle.db.backup-'))).toHaveLength(1);
  sqlite.close();
});
