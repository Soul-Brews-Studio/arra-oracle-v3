// The undo never writes a row under an id that is another space's note now, whatever the row was at move time, and it asks
// whose the id is again before every batch (#3436).
import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { apply, cli, dropNote, names, seedNotes, seedShared, sharedHitsAs, textOf } from '@tests/_support/private-cli-kit.ts';
import { local, sqlite } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 3);
const ORPHAN = 'relic-secretid-orphan', ENTITY = `relic-secretid-gone:entity:word`;
seedNotes('relic', RELIC);
await seedShared([...RELIC, ORPHAN, ENTITY].map((id) => ({ id, space: 'relic' })));
const side = path.join(tempDir('private-undo-owner-'), 'side.jsonl');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

/** Both shared collections, searched by meaning as `space`, for the text of note `id`. */
const textsFound = async (space: string, id: string) => (await sharedHitsAs(space, textOf(id))).filter((hit) => hit.text.includes('secretwording'));

test('rows whose note was gone at move time are not written under another space\'s id', async () => {
  expect((await cli(apply('move-old-rows', 'relic', '--side-file', side))).code).toBe(0);
  // The same ids are now notes of another space, with no vector in the shared store yet.
  seedNotes('acme', [ORPHAN, ENTITY.split(':entity:')[0]!]);
  const { out } = await cli(apply('undo-move', 'relic', '--side-file', side), {
    hooks: { batchSize: 1 },
  });
  expect(out).toContain('(left out): 4; copied back: 6');
  expect(await textsFound('acme', ORPHAN)).toEqual([]);
  expect(await textsFound('acme', ENTITY)).toEqual([]);
});

test('an id that changes its space between two batches is left out of the later one', async () => {
  const again = `${side}-2`;
  expect((await cli(apply('move-old-rows', 'relic', '--side-file', again))).code).toBe(0);
  let moved = false;
  await cli(apply('undo-move', 'relic', '--side-file', again), {
    hooks: {
      batchSize: 1,
      batchWritten: () => {
        if (moved) return;
        moved = true;
        // The last id of the side file is another space's note from here on, and the second a note that is gone.
        sqlite.query('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run('acme', RELIC[2]!);
        dropNote(RELIC[1]!);
      },
    },
  });
  expect(moved).toBe(true);
  expect(await textsFound('acme', RELIC[2]!)).toEqual([]);
  expect(await textsFound('default', RELIC[1]!)).toEqual([]);
});
