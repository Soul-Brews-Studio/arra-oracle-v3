/** Only ledger files are removed, oldest first by creation time (not by name), and each kind is kept separately. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { rotateBackups } from '@/indexer/backup-ledger.ts';
import { ledgerFiles, makeDir, names, seed, seedLedgered } from './backup-harness.ts';

let ctx: ReturnType<typeof makeDir>;
beforeEach(() => { ctx = makeDir(); });
afterEach(() => ctx.cleanup());

test('removes the oldest by creation time, keeps the newest `keep`, leaves unlisted files alone', () => {
  const { dir, dbPath } = ctx;
  // Names sort the opposite way to creation time, so a name sort would remove the wrong files.
  seedLedgered(dbPath, 'oracle.db.backup-c', 'backup', 100);
  seedLedgered(dbPath, 'oracle.db.backup-b', 'backup', 200);
  seedLedgered(dbPath, 'oracle.db.backup-a', 'backup', 300);
  seedLedgered(dbPath, 'oracle.db.export-1.json', 'export-json', 50);
  seed(dir, 'oracle.db.backup-unlisted');

  rotateBackups(dbPath, 2);

  expect(names(dir)).toEqual([
    'oracle.db.backup-a', 'oracle.db.backup-b', 'oracle.db.backup-unlisted',
    'oracle.db.backups.json', 'oracle.db.export-1.json',
  ]);
  expect(ledgerFiles(dbPath).sort()).toEqual(['oracle.db.backup-a', 'oracle.db.backup-b', 'oracle.db.export-1.json']);
});
