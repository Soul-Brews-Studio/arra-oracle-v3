import { afterAll, expect, test } from 'bun:test';
import { NOTE, documents, sandbox } from './harness.ts';
import { vaultRetro } from '@tests/indexer/retro-ids/harness.ts';

test('the same text twice inside one project is not a cross-vault copy and is not marked', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  // Two sessions of one vault share a project.
  sb.write(sb.vaults, vaultRetro('Acme', 'one'), NOTE);
  await sb.index(sb.vaults);
  sb.write(`${sb.tmp}/vaults-b`, vaultRetro('Acme', 'one').replace('10.00_session', '12.00_again'), NOTE);
  await sb.index(`${sb.tmp}/vaults-b`, { append: true });

  const rows = documents(sb, "id LIKE 'retro_%'");
  expect(rows).toHaveLength(2);
  expect(new Set(rows.map((r) => r.project)).size).toBe(1);
  expect(rows.map((r) => r.superseded_by)).toEqual([null, null]);
}, 60_000);
