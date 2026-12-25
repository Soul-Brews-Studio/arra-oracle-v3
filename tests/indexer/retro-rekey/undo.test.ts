import { afterAll, expect, test } from 'bun:test';
import { Database } from 'bun:sqlite';
import { BODY, marks, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';
import { undoRekeys } from '@/indexer/retro-rekey.ts';

test('undo clears the re-key marks and no others', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0) });
  seedOld(sb, { id: oldId(3), supersededBy: 'learning_by_hand', supersededReason: 'merged by hand' });
  seedOld(sb, { id: 'learning_x', supersededBy: 'learning_y', supersededReason: 'superseded by indexer reindex' });
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });
  expect(marks(sb)[oldId(0)].superseded_by).not.toBeNull();

  const sqlite = new Database(sb.dbPath);
  try { expect(undoRekeys(sqlite)).toBe(1); } finally { sqlite.close(); }

  const m = marks(sb);
  expect(m[oldId(0)]).toMatchObject({ superseded_by: null, superseded_reason: null });
  expect(m[oldId(3)]).toMatchObject({ superseded_by: 'learning_by_hand', superseded_reason: 'merged by hand' });
  expect(m.learning_x).toMatchObject({ superseded_by: 'learning_y', superseded_reason: 'superseded by indexer reindex' });
}, 60_000);
