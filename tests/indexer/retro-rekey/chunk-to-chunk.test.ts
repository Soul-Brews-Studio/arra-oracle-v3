import { afterAll, expect, test } from 'bun:test';
import { LONG, marks, newId, oldId, ONE, sandbox, seedOld } from '@tests/indexer/retro-rekey/harness.ts';

test('re-reading a vault marks the old-shape row superseded by the new row of the same section and chunk', async () => {
  const sb = await sandbox();
  afterAll(() => sb.cleanup());
  seedOld(sb, { id: oldId(0, 0) });
  seedOld(sb, { id: oldId(0, 1) });
  seedOld(sb, { id: oldId(1) }); // an unchunked section of the old index
  sb.write(sb.vaults, ONE, `${LONG('First')}\n${LONG('Second').replace(/Paragraph 3.*\n\n?/s, '')}`);
  await sb.index(sb.vaults, { append: true });

  const m = marks(sb);
  expect(m[newId('one', 0, 1)]).toBeDefined(); // the new rows exist, and are live
  expect(m[oldId(0, 0)].superseded_by).toBe(newId('one', 0, 0));
  expect(m[oldId(0, 1)].superseded_by).toBe(newId('one', 0, 1));
  expect(m[oldId(1)].superseded_by).toBe(newId('one', 1, 0)); // unchunked is chunk 0
  expect(m[newId('one', 0, 0)].superseded_by).toBeNull();
}, 60_000);
