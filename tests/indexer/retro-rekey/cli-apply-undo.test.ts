import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, newId, ONE, oldId, runCli, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';
import { RETRO_REKEY_REASON } from '@/indexer/retro-rekey.ts';

test('--apply marks the old rows with the tag, a second --apply marks none, --undo clears exactly those', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });
  seedOld(sb, { id: oldId(0) });
  seedOld(sb, { id: oldId(4), supersededBy: 'learning_by_hand', supersededReason: 'merged by hand' });
  const before = marks(sb);

  expect((await runCli(sb.dbPath, '--apply')).out).toContain('marked 1,');
  const applied = marks(sb);
  expect(applied[oldId(0)]).toMatchObject({ superseded_by: newId('one', 0), superseded_reason: RETRO_REKEY_REASON });
  expect(applied[oldId(4)]).toEqual(before[oldId(4)]);

  expect((await runCli(sb.dbPath, '--apply')).out).toContain('marked 0,');
  expect(marks(sb)).toEqual(applied);

  expect((await runCli(sb.dbPath, '--undo')).out).toContain('cleared 1 mark(s)');
  expect(marks(sb)).toEqual(before);
}, 60_000);
