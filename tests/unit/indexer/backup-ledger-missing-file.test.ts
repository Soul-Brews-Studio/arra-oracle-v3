/** A ledger entry whose file is gone is dropped quietly: no throw, no log, the other entries stay. */
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'fs';
import { rotateBackups, writeLedger } from '@/indexer/backup-ledger.ts';
import { ledgerFiles, makeDir, names, seedLedgered } from './backup-harness.ts';

let ctx: ReturnType<typeof makeDir>;
beforeEach(() => { ctx = makeDir(); });
afterEach(() => ctx.cleanup());

test('missing file: rotation does not throw, drops the entry, and keeps counting the live ones', () => {
  const { dir, dbPath } = ctx;
  seedLedgered(dbPath, 'oracle.db.backup-old', 'backup', 1);
  const gone = seedLedgered(dbPath, 'oracle.db.backup-gone', 'backup', 2);
  seedLedgered(dbPath, 'oracle.db.backup-new', 'backup', 3);
  fs.unlinkSync(gone); // someone removed it by hand
  const warn = spyOn(console, 'warn');

  expect(() => rotateBackups(dbPath, 2)).not.toThrow();

  expect(ledgerFiles(dbPath)).toEqual(['oracle.db.backup-old', 'oracle.db.backup-new']);
  expect(names(dir)).toContain('oracle.db.backup-old'); // the gone entry did not count toward keep
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});

test('an entry that tries to name a path outside the directory is dropped and nothing outside is touched', () => {
  const { dir, dbPath } = ctx;
  const outside = `${dir}-outside.txt`;
  fs.writeFileSync(outside, 'keep me');
  try {
    writeLedger(dbPath, [{ file: `../${outside.split('/').pop()}`, kind: 'backup', at: 1 }]);
    expect(() => rotateBackups(dbPath, 1)).not.toThrow();
    expect(fs.existsSync(outside)).toBe(true);
    expect(ledgerFiles(dbPath)).toEqual([]);
  } finally {
    fs.unlinkSync(outside);
  }
});
