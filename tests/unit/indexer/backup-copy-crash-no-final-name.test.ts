/** A crash between the copy and the rename (or in the middle of the copy) never leaves a file under the final name. */
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test';
import fs from 'fs';
import { backupDatabase } from '@/indexer/backup.ts';
import { ledgerFiles, makeDb, makeDir, names } from './backup-harness.ts';

let ctx: ReturnType<typeof makeDir>;
beforeEach(() => { ctx = makeDir(); });
afterEach(() => ctx.cleanup());

const finalNames = (dir: string) => names(dir).filter((f) => f.startsWith('oracle.db.backup-'));
const strays = (dir: string) => names(dir).filter((f) => f.startsWith('oracle.db.tmp-'));

test('copy done, rename fails: no oracle.db.backup-* file, no temp left, nothing in the ledger', () => {
  const { dir, dbPath } = ctx;
  const { sqlite, config } = makeDb(dbPath);
  const real = fs.renameSync;
  const spy = spyOn(fs, 'renameSync').mockImplementation(((from: any, to: any) => {
    if (String(from).includes('oracle.db.tmp-')) throw new Error('simulated crash before rename');
    return real(from, to);
  }) as typeof fs.renameSync);
  try {
    backupDatabase(sqlite, config);
  } finally {
    spy.mockRestore();
  }
  expect(finalNames(dir)).toEqual([]);
  expect(strays(dir)).toEqual([]);
  expect(ledgerFiles(dbPath).filter((f) => f.startsWith('oracle.db.backup-'))).toEqual([]);
  sqlite.close();
});

test('copy dies half-way: the partial bytes never carry the final name', () => {
  const { dir, dbPath } = ctx;
  const { sqlite, config } = makeDb(dbPath);
  // Another process makes the copy (src/util/state-file.ts): it writes a part of it and ends.
  const spy = spyOn(Bun, 'spawnSync').mockImplementation(((command: string[]) => {
    fs.writeFileSync(command.at(-1)!, 'partial');
    return { exitCode: 1, stderr: Buffer.from('simulated crash mid-copy') };
  }) as never);
  try {
    backupDatabase(sqlite, config);
    expect(spy).toHaveBeenCalledTimes(1);
  } finally {
    spy.mockRestore();
  }
  expect(finalNames(dir)).toEqual([]);
  expect(strays(dir)).toEqual([]);
  sqlite.close();
});

test('control: without a crash the backup appears under its final name and in the ledger', () => {
  const { dir, dbPath } = ctx;
  const { sqlite, config } = makeDb(dbPath);
  backupDatabase(sqlite, config);
  expect(finalNames(dir)).toHaveLength(1);
  expect(ledgerFiles(dbPath)).toContain(finalNames(dir)[0]);
  sqlite.close();
});
