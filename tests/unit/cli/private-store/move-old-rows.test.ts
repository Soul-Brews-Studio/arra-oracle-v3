// `private-store move-old-rows` and `undo-move` (#3436): only the space's rows leave the shared store, after a checked copy,
// and come back exactly, without anything being embedded.
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, dropNote, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { local, sqlite } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 12);
seedNotes('relic', RELIC);
seedNotes('cedar', ['cedar-1']);
seedNotes('default', ['plain-1']);
// An entity row of a relic note, and a row whose note was removed: both say relic.
await seedShared([...RELIC.map((id) => ({ id, space: 'relic' })), { id: `${RELIC[0]}:entity:0`, space: 'relic' }, { id: 'relic-gone', space: 'relic' },
  { id: 'cedar-1', space: 'cedar' }, { id: 'plain-1', space: 'default' }]);
const before = await sharedRows();
const side = path.join(tempDir('private-side-'), 'side.jsonl');
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const idsOf = (rows: string[][]) => rows.map((list) => list.map((row) => JSON.parse(row)[0]));

test('a dry run removes nothing and writes no file', async () => {
  const { code, out } = await cli(['move-old-rows', '--space', 'relic', '--side-file', side]);
  expect(code).toBe(0);
  expect(out).toContain('rows of space relic in the shared store: 28');
  expect(fs.existsSync(side)).toBe(false);
  expect(await sharedRows()).toEqual(before);
});

test('--apply copies them to a closed file, then removes them', async () => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', side));
  expect(out).toContain('removed from the shared store: 28');
  expect(code).toBe(0);
  expect(idsOf(await sharedRows())).toEqual([['cedar-1', 'plain-1'], ['cedar-1', 'plain-1']]);
  expect(fs.statSync(side).mode & 0o777).toBe(0o600);
  expect(fs.existsSync(`${side}.partial`)).toBe(false);
  expect(out).not.toMatch(/secretwording|secretpath|secretid|side\.jsonl/);
  expect(local.asked).toEqual([]);
});

test('the undo copies them back as they were, once', async () => {
  const dry = await cli(['undo-move', '--space', 'relic', '--side-file', side]);
  expect(dry.out).toContain('to copy back: 28');
  expect((await sharedRows())[0]!.length).toBe(2);
  const { code, out } = await cli(apply('undo-move', 'relic', '--side-file', side));
  expect(code).toBe(0);
  expect(out).not.toMatch(/secretwording|secretpath|secretid/);
  expect(await sharedRows()).toEqual(before);
  expect((await cli(apply('undo-move', 'relic', '--side-file', side))).out).toContain('already in the shared store: 28');
  expect(await sharedRows()).toEqual(before);
  expect(local.asked).toEqual([]);
});

test('the undo leaves out a note removed or moved since', async () => {
  const again = `${side}-2`;
  expect((await cli(apply('move-old-rows', 'relic', '--side-file', again))).code).toBe(0);
  dropNote(RELIC[1]!);
  sqlite.query('UPDATE oracle_documents SET tenant_id = ? WHERE id = ?').run('cedar', RELIC[2]!);
  const { out } = await cli(apply('undo-move', 'relic', '--side-file', again));
  expect(out).toContain('of notes gone, or in another space now (left out): 4; copied back: 24');
  for (const ids of idsOf(await sharedRows())) expect(ids.filter((id) => id === RELIC[1] || id === RELIC[2])).toEqual([]);
});

test('a side file of another space is refused', async () => {
  const { code, out } = await cli(apply('undo-move', 'cedar', '--side-file', side));
  expect([code, out.includes('of another space')]).toEqual([1, true]);
});

test('the undo refuses a side file that was changed: its text would go into the shared store', async () => {
  const changed = `${side}-changed`;
  fs.writeFileSync(changed, fs.readFileSync(side, 'utf8').replace('secretwording', 'otherwording'), { mode: 0o600 });
  const rows = await sharedRows();
  const { code, out } = await cli(apply('undo-move', 'relic', '--side-file', changed));
  expect([code, out.includes('not whole')]).toEqual([1, true]);
  expect(await sharedRows()).toEqual(rows);
});
