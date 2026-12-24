import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { BODY, RETRO, sandbox } from '@tests/indexer/retro-ids/harness.ts';

test('the retro id is the same whether ORACLE_REPO_ROOT is the aggregate vault or the repo itself', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  const repo = path.join(sb.vaults, 'github.com', 'Acme', 'one');
  sb.write(repo, RETRO, BODY('first'));

  await sb.index(sb.vaults);                       // root = aggregate vault: source_file starts at github.com/
  const fromAggregate = sb.rows().filter((r) => r.id.startsWith('retro_')).map((r) => r.id);
  await sb.index(repo, { append: true });           // root = the repo: source_file is ψ/memory/...
  const afterRepoRoot = sb.rows().filter((r) => r.id.startsWith('retro_'));

  expect(fromAggregate).toEqual(['retro_github.com/Acme/one/ψ/memory/retrospectives/2026-12/21/10.00_session_0']);
  // Same ids, so the second root added no row (its different source_file is refused by the takeover guard).
  expect(afterRepoRoot.map((r) => r.id)).toEqual(fromAggregate);
}, 60_000);
