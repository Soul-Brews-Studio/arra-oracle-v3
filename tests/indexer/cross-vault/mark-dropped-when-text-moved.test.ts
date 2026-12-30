import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { planMarks } from '@/indexer/duplicates-mark.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('--mark drops a pair whose stored texts are not equal, even when the recorded fingerprints say they are', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  const db = new Database(sb.dbPath);
  try {
    db.run('UPDATE oracle_documents SET superseded_by = NULL, superseded_at = NULL, superseded_reason = NULL');
    expect(planMarks(db).pairs).toHaveLength(1);
    // The first copy's text is edited by a writer that does not record fingerprints: the table is now stale for it.
    db.run('DELETE FROM oracle_fts WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 = ?)', [first.id]);
    db.run("INSERT INTO oracle_fts (id, content, concepts) VALUES (?, 'An edited note that no longer matches the copy at all, long enough.', '')", [first.id]);
    const plan = planMarks(db);
    expect(plan.pairs).toHaveLength(0);
    expect(plan.stale).toBe(1);
    expect(copy.id).not.toBe(first.id);
  } finally { db.close(); }
}, 60_000);
