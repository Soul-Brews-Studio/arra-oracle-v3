import { afterAll, expect, test } from 'bun:test';
import { marks, oldId, runCli, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

test('--dry-run --assume-reread counts what a re-read of the same files would mark, and writes nothing', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0) });
  seedOld(sb, { id: oldId(0, 1) });
  seedOld(sb, { id: oldId(3), createdBy: 'oracle_learn' }); // not the indexer's: never counted
  const before = marks(sb);

  const { out, code } = await runCli(sb.dbPath, '--dry-run', '--assume-reread');
  expect(code).toBe(0);
  expect(out).toContain('PROJECTION');
  expect(out).toContain('new-shape retro rows (live, projected): 2');
  expect(out).toContain('rows that would be marked: 2  (chunk to chunk 2,');
  expect(out).toContain('old-shape rows left live (no same-file new row): 0');
  expect(marks(sb)).toEqual(before);
}, 60_000);
