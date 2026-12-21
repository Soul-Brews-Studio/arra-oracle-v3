import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { backfillFingerprints, countMissing } from '@/indexer/duplicates-backfill.ts';
import { applyMarks, planMarks } from '@/indexer/duplicates-mark.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('backfill then --mark gives rows already in the database the same mark the writer gives a new row', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  const writerMark = { by: copy.superseded_by, reason: copy.superseded_reason };

  const db = new Database(sb.dbPath);
  try {
    // Rows as an older indexer left them: no fingerprint, no mark.
    db.run('DELETE FROM oracle_text_fingerprint');
    db.run('UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL');
    const rows = (db.query('SELECT COUNT(*) AS n FROM oracle_documents').get() as { n: number }).n;
    expect(countMissing(db)).toBe(rows);

    expect(backfillFingerprints(db, { dryRun: true })).toMatchObject({ scanned: rows, written: 0 });
    expect(countMissing(db)).toBe(rows); // a dry run writes nothing
    const filled = backfillFingerprints(db, { batch: 1 }); // one row per batch: the resume path
    expect(filled).toMatchObject({ scanned: rows, written: rows, skipped: 0 });
    expect(countMissing(db)).toBe(0);

    const plan = planMarks(db);
    expect(plan.pairs).toEqual([{ id: copy.id, successor: first.id, tenant: 'default', project: copy.project! }]);
    expect(plan).toMatchObject({ groups: 1, stale: 0 });
    expect(applyMarks(db, plan.pairs)).toEqual({ marked: 1, skipped: 0 });
    expect(applyMarks(db, plan.pairs)).toEqual({ marked: 0, skipped: 1 }); // already marked: nothing changes
  } finally { db.close(); }

  expect(writerMark).toEqual({ by: first.id, reason: DUP_REASON });
  expect(documents(sb, "id LIKE 'retro_%'").map((r) => [r.superseded_by, r.superseded_reason])).toEqual([[null, null], [first.id, DUP_REASON]]);
}, 60_000);
