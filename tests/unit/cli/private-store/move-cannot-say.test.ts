// Rows the commands cannot attribute are counted, and the space is then not reported clean (#3436).
import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { local } from '@tests/_support/private-live-kit.ts';
import { writeShared } from '@tests/_support/private-shared-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 2);
seedNotes('relic', RELIC);
seedNotes('cedar', ['cedar-secretid-1']);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
// No note and no stamp; no note and an empty stamp; stamped relic, but the note is another space's now.
await writeShared('lost-secretid-1', { metadata: { type: 'learning' } });
await writeShared('lost-secretid-2:entity:word', { metadata: { tenant_id: '', type: 'learning' } });
await writeShared('cedar-secretid-1', { metadata: { tenant_id: 'relic', type: 'learning' } });
const side = path.join(tempDir('private-cannot-say-'), 'side.jsonl');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

const SAYS = ['cannot say whose (no note, and no stamp): 4', 'stamped with this space, but the note is in another: 2'];

test.each([
  ['status', ['status', '--space', 'relic']],
  ['a dry run of move-old-rows', ['move-old-rows', '--space', 'relic']],
  ['move-old-rows', apply('move-old-rows', 'relic', '--side-file', side)],
  ['status after the move', ['status', '--space', 'relic']],
])('%s counts them and does not end clean', async (_name, argv) => {
  const { code, out } = await cli(argv);
  for (const line of SAYS) expect(out).toContain(line);
  expect(out).not.toMatch(/secretid|secretwording/);
  expect(code).toBe(1);
});

test('they stay where they are', async () => {
  for (const rows of await sharedRows()) expect(rows.length).toBe(3);
});
