import { afterAll, expect, test } from 'bun:test';
import { BODY, marks, newId, oldId, sandbox, seedOld, vaultRetro } from '@tests/indexer/retro-rekey/harness.ts';

test('the old row left by two vaults that share a basename is marked only against the vault whose file it holds', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  // the old index had ONE row for the basename: the last vault to write it (two) won
  seedOld(sb, { id: oldId(0), sourceFile: vaultRetro('Acme', 'two'), project: 'github.com/acme/two' });
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), BODY('first'));
  sb.write(sb.vaults, vaultRetro('Acme', 'two'), BODY('second'));
  await sb.index(sb.vaults, { append: true });

  const m = marks(sb);
  expect(m[oldId(0)].superseded_by).toBe(newId('two', 0)); // not vault one's row
  expect(m[newId('one', 0)].superseded_by).toBeNull();
  expect(m[newId('two', 0)].superseded_by).toBeNull();
}, 60_000);

test('an old row whose source_file is another file of the same basename stays live', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0), sourceFile: vaultRetro('Acme', 'gone'), project: 'github.com/acme/gone' });
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), BODY('first'));
  await sb.index(sb.vaults, { append: true });

  expect(marks(sb)[oldId(0)]).toMatchObject({ superseded_by: null, superseded_reason: null });
}, 60_000);
