import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, ONE, ONE_PROJECT, oldId, runCli, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

test('--dry-run prints the counts by project and changes nothing', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, ONE, BODY('only'));
  await sb.index(sb.vaults, { append: true });
  seedOld(sb, { id: oldId(0) }); // an old row that appeared after the new one: the state of a database read by the new code
  seedOld(sb, { id: oldId(9), sourceFile: 'github.com/Acme/other/ψ/x.md', project: 'github.com/acme/other' }); // another file: stays
  const before = marks(sb);

  const { out, code } = await runCli(sb.dbPath, '--dry-run');
  expect(code).toBe(0);
  expect(out).toContain('rows that would be marked: 1');
  expect(out).toContain('old-shape retro rows (live, indexer-made): 2');
  expect(out).toContain('old-shape rows left live (no same-file new row): 1');
  expect(out).toMatch(new RegExp(`1  ${ONE_PROJECT}`));
  expect(marks(sb)).toEqual(before);
}, 60_000);
