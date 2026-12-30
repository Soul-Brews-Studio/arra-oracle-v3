/** Cluster B (B2): a person's supersede mark (oracle_supersede, verify, soft delete) survives a re-read, changed file or not. */
import { afterEach, expect, test } from 'bun:test';
import { doc, exec, idsOf, makeHarness, pause, restoreHarness, runIndex, writeLearning, writeVault } from './support.ts';

afterEach(restoreHarness);
const MARK = "superseded_by = 'someone-elses-note', superseded_at = 1234, superseded_reason = 'duplicate, kept the other'";
const marks = (row: any) => ({ by: row.superseded_by, at: row.superseded_at, reason: row.superseded_reason });
const PERSON = { by: 'someone-elses-note', at: 1234, reason: 'duplicate, kept the other' };

test('the mark on an unchanged chunk stays', async () => {
  const h = makeHarness('person-same');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  exec(h.dbPath, `UPDATE oracle_documents SET ${MARK} WHERE id = '${alpha}'`);
  await pause();
  await runIndex(h);
  expect(marks(doc(h, alpha))).toEqual(PERSON);
}, 60_000);

test('the mark on a chunk whose file changed stays, although the row is written again', async () => {
  const h = makeHarness('person-changed');
  writeVault(h);
  await runIndex(h);
  const [alpha] = idsOf(h, '2026-12-01_alpha.md');
  const before = doc(h, alpha) as any;
  exec(h.dbPath, `UPDATE oracle_documents SET ${MARK} WHERE id = '${alpha}'`);
  await pause();
  writeLearning(h, '2026-12-01_alpha.md', '# Alpha\n\nAlpha was edited after a person superseded it.\n');
  await runIndex(h);
  const after = doc(h, alpha) as any;
  expect(after.indexed_at).toBeGreaterThan(before.indexed_at); // it was written
  expect(marks(after)).toEqual(PERSON);
}, 60_000);
