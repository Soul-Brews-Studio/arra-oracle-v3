import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { DUP_REASON } from '@/indexer/duplicate-marks.ts';
import { countMarks, undoMarks } from '@/indexer/duplicates-mark.ts';
import { documents, noteInTwoVaults, sandbox } from './harness.ts';

test('undo clears exactly the tagged marks and leaves every other supersede mark alone', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const db = new Database(sb.dbPath);
  try {
    // A mark the indexer's reindex made, on a row that has nothing to do with the duplicates.
    sb.write(sb.vaults, 'github.com/Acme/one/ψ/memory/learnings/old.md', 'An older learning that a later reindex replaced, long enough.\n');
    await sb.index(sb.vaults, { append: true });
    db.run("UPDATE oracle_documents SET superseded_by = (SELECT id FROM oracle_documents WHERE id LIKE 'retro_%' ORDER BY rowid LIMIT 1), superseded_at = 5, superseded_reason = 'superseded by indexer reindex' WHERE type = 'learning'");
    expect(countMarks(db)).toBe(1);

    expect(undoMarks(db)).toBe(1);
    expect(countMarks(db)).toBe(0);
    expect(undoMarks(db)).toBe(0); // a second undo has nothing to do
  } finally { db.close(); }

  const retro = documents(sb, "id LIKE 'retro_%'");
  expect(retro.map((r) => r.superseded_by)).toEqual([null, null]);
  expect(retro.map((r) => r.superseded_reason)).toEqual([null, null]);
  const other = documents(sb, "type = 'learning'");
  expect(other).toHaveLength(1);
  expect(other[0].superseded_reason).toBe('superseded by indexer reindex');
  expect(other[0].superseded_reason).not.toBe(DUP_REASON);
}, 60_000);
