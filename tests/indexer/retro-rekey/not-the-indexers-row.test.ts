import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

test('a row written by someone other than the indexer is not touched', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0), createdBy: 'oracle_learn' });
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });

  expect(marks(sb)[oldId(0)]).toMatchObject({ superseded_by: null, superseded_reason: null });
}, 60_000);
