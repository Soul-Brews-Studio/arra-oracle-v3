import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, newId, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

test('a row somebody else superseded is left as it was', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0), supersededBy: 'learning_by_hand', supersededReason: 'merged by hand' });
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });

  const row = marks(sb)[oldId(0)];
  expect(row.superseded_by).toBe('learning_by_hand');
  expect(row.superseded_reason).toBe('merged by hand');
  expect(marks(sb)[newId('one', 0)].superseded_by).toBeNull();
}, 60_000);
