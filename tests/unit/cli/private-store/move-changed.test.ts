// A row leaves the shared store only while it is still the one that was copied: id, stamp, text and vector (#3436).
import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, sharedRows, textOf } from '@tests/_support/private-cli-kit.ts';
import { local } from '@tests/_support/private-live-kit.ts';
import { writeShared, type Rewrite } from '@tests/_support/private-shared-kit.ts';
import { vectorOf } from '@tests/_support/private-store-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 4);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const dir = tempDir('private-changed-');
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const idsOf = (rows: string[][]) => rows.map((list) => list.map((row) => JSON.parse(row)[0]));

const CHANGES: Array<[string, Rewrite]> = [
  ['text', { text: 'made-up newer wording' }],
  ['stamp', { metadata: { tenant_id: 'default', type: 'learning' } }],
  ['vector', { vector: vectorOf('made-up something else') }],
];

test.each(CHANGES)('a row whose %s changed after the copy was written: nothing is removed', async (name, change) => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, `early-${name}`)), { hooks: { written: () => writeShared(RELIC[1]!, change) } });
  expect(code).toBe(1);
  expect(out).not.toContain('removed from the shared store');
  for (const ids of idsOf(await sharedRows())) expect(ids).toEqual(RELIC);
  await writeShared(RELIC[1]!, {});
});

test.each(CHANGES)('a row whose %s changed after the last look stays, and the run says so', async (name, change) => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, `late-${name}`)), { hooks: { checked: () => writeShared(RELIC[1]!, change) } });
  expect(out).toContain('removed from the shared store: 6');
  expect(out).toContain('left in the store because they changed since they were copied: 2');
  expect(code).toBe(1);
  for (const ids of idsOf(await sharedRows())) expect(ids).toEqual([RELIC[1]!]);
  await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
  expect(textOf(RELIC[1]!)).toContain('secretwording');
});
