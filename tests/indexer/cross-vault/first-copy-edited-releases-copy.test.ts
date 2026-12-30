import { afterAll, expect, test } from 'bun:test';
import { vaultRetro } from '@tests/indexer/retro-ids/harness.ts';
import { OTHER_NOTE, documents, noteInTwoVaults, sandbox } from './harness.ts';

test('when the first copy is edited, the copy no longer duplicates it and goes live, though its own file did not change', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  expect(copy.superseded_by).toBe(first.id);

  sb.write(sb.vaults, vaultRetro('Acme', 'one'), OTHER_NOTE);
  await sb.index(sb.vaults, { append: true });

  expect(documents(sb, `id = '${copy.id}'`)[0]).toMatchObject({ superseded_by: null, superseded_at: null, superseded_reason: null });
  expect(documents(sb, `id = '${first.id}'`)[0].superseded_by).toBeNull();
}, 60_000);
