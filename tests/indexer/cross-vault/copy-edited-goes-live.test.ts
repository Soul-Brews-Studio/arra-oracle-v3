import { afterAll, expect, test } from 'bun:test';
import { vaultRetro } from '@tests/indexer/retro-ids/harness.ts';
import { OTHER_NOTE, documents, noteInTwoVaults, sandbox } from './harness.ts';

test('a copy whose own text is edited goes live again', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  const { rootB } = await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  expect(copy.superseded_by).toBe(first.id);

  sb.write(rootB, vaultRetro('Acme', 'two'), OTHER_NOTE); // a different note now: shown on its own
  await sb.index(rootB, { append: true });
  expect(documents(sb, `id = '${copy.id}'`)[0]).toMatchObject({ superseded_by: null, superseded_at: null, superseded_reason: null });
}, 60_000);
