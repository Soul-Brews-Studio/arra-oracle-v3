/**
 * Rotation removes ledger files beyond keep and never a hand-made safety copy, even one whose name sits in
 * the oracle.db.backup-* family, nor its -wal / -shm sidecars. The old name-sorted rotation deleted all three.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'fs';
import { rotateBackups } from '@/indexer/backup-ledger.ts';
import { makeDir, names, seed, seedLedgered } from './backup-harness.ts';

let ctx: ReturnType<typeof makeDir>;
beforeEach(() => { ctx = makeDir(); });
afterEach(() => ctx.cleanup());

test('a hand-made backup and its sidecars survive a rotation that removes ledger files', () => {
  const { dir, dbPath } = ctx;
  const handMade = 'oracle.db.backup-2026-12-07-pre-hash-cleanup';
  seed(dir, handMade, 'only safety copy');
  seed(dir, `${handMade}-wal`);
  seed(dir, `${handMade}-shm`);
  seed(dir, 'oracle.db.export-by-hand.json');
  for (let i = 1; i <= 4; i++) seedLedgered(dbPath, `oracle.db.backup-2026-12-2${i}T00-00-00-000Z`, 'backup', i);

  rotateBackups(dbPath, 2);

  const left = names(dir);
  expect(left).toContain(handMade);
  expect(left).toContain(`${handMade}-wal`);
  expect(left).toContain(`${handMade}-shm`);
  expect(left).toContain('oracle.db.export-by-hand.json');
  expect(fs.readFileSync(`${dir}/${handMade}`, 'utf8')).toBe('only safety copy');
  expect(left.filter((f) => f.startsWith('oracle.db.backup-2026-12-2'))).toHaveLength(2); // rotation did run
});
