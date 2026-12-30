import { afterAll, expect, test } from 'bun:test';
import { BODY, sandbox, vaultRetro } from '@tests/indexer/retro-ids/harness.ts';

test('two vaults with the same retro filename get two rows, each with its own text and source_file', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), BODY('first'));
  sb.write(sb.vaults, vaultRetro('Acme', 'two'), BODY('second'));
  await sb.index(sb.vaults);

  const retro = sb.rows().filter((r) => r.id.startsWith('retro_'));
  expect(retro.map((r) => r.id)).toEqual([
    'retro_github.com/Acme/one/ψ/memory/retrospectives/2026-12/21/10.00_session_0',
    'retro_github.com/Acme/two/ψ/memory/retrospectives/2026-12/21/10.00_session_0',
  ]);
  expect(retro.map((r) => r.source_file)).toEqual([vaultRetro('Acme', 'one'), vaultRetro('Acme', 'two')]);
  const texts = sb.texts();
  expect(texts[retro[0].id]).toContain('The first vault');
  expect(texts[retro[1].id]).toContain('The second vault');
}, 60_000);
