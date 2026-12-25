import fs from 'node:fs';
import path from 'node:path';
import { afterAll, expect, test } from 'bun:test';
import { vaultRetro } from '@tests/indexer/retro-ids/harness.ts';
import { OTHER_NOTE, documents, noteInTwoVaults, sandbox } from './harness.ts';

test('when the first copy leaves the index (smart delete), the copy is the only copy and goes live', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  await noteInTwoVaults(sb);
  const [first, copy] = documents(sb, "id LIKE 'retro_%'");
  // A second file keeps vault one at two notes, so removing the first copy's file deletes half of its rows, which the guard allows.
  sb.write(sb.vaults, vaultRetro('Acme', 'one').replace('10.00_session', '11.00_other'), OTHER_NOTE);
  await sb.index(sb.vaults, { append: true });
  fs.rmSync(path.join(sb.vaults, vaultRetro('Acme', 'one')));

  sb.write(sb.vaults, 'ψ/memory/learnings/root.md', 'A root-level learning, so the root has a ψ/memory the indexer accepts.\n');
  await sb.index(sb.vaults); // not an append: stale rows are deleted

  expect(documents(sb, `id = '${first.id}'`)).toHaveLength(0);
  expect(documents(sb, `id = '${copy.id}'`)[0]).toMatchObject({ superseded_by: null, superseded_at: null, superseded_reason: null });
}, 60_000);
