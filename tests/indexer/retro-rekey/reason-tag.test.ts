import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';
import { RETRO_REKEY_REASON } from '@/indexer/retro-rekey.ts';

test('the mark carries the re-key reason, not the generic reindex one, and a second run changes nothing', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0) });
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });
  const first = marks(sb);
  expect(first[oldId(0)].superseded_reason).toBe(RETRO_REKEY_REASON);
  expect(RETRO_REKEY_REASON).toBe('re-keyed: retro id carries its path');

  await sb.index(sb.vaults, { append: true });
  expect(marks(sb)).toEqual(first);
}, 60_000);
