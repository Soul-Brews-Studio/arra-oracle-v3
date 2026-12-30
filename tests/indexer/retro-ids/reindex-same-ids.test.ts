import { afterAll, expect, test } from 'bun:test';
import { BODY, RETRO, sandbox, vaultRetro } from '@tests/indexer/retro-ids/harness.ts';

test('re-indexing the same vault gives the same retro ids twice, with no new rows', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), BODY('first'));
  sb.write(sb.vaults, vaultRetro('Acme', 'two'), BODY('second'));
  sb.write(sb.vaults, RETRO, BODY('root-level')); // no project segment: keeps its root-relative path
  await sb.index(sb.vaults);
  const first = sb.rows();
  await sb.index(sb.vaults);
  const second = sb.rows();

  expect(first.filter((r) => r.id.startsWith('retro_')).map((r) => r.id)).toEqual([
    'retro_github.com/Acme/one/ψ/memory/retrospectives/2026-12/21/10.00_session_0',
    'retro_github.com/Acme/two/ψ/memory/retrospectives/2026-12/21/10.00_session_0',
    'retro_ψ/memory/retrospectives/2026-12/21/10.00_session_0',
  ]);
  expect(second).toEqual(first);
}, 60_000);
