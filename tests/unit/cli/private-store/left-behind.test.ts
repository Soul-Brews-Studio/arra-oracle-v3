// What a command leaves on the disk holds no text it did not have to: no copy of the database, no side file in the data dir (#3436).
import { afterAll, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { ENV, local, root } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 3);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const before = await sharedRows();
const outside = tempDir('private-left-');
afterAll(async () => { await closeLanceStores(); await local.stop(); });

test.each([['status'], ['move-old-rows'], ['fill']])('a dry run of %s reads the database where it is', async (command) => {
  expect(fs.statSync(`${ENV.ORACLE_DB_PATH}-wal`).size).toBeGreaterThan(0);
  const copies = spyOn(fs, 'copyFileSync'), made = spyOn(fs, 'mkdtempSync');
  try {
    const { out } = await cli([command, '--space', 'relic']);
    expect(out).toContain(command === 'move-old-rows' ? 'rows of space relic in the shared store: 6' : 'notes: 3');
    expect([copies.mock.calls, made.mock.calls]).toEqual([[], []]);
  } finally { copies.mockRestore(); made.mockRestore(); }
});

fs.mkdirSync(path.join(root, 'kept'), { mode: 0o700 });
fs.symlinkSync(path.join(root, 'kept'), path.join(outside, 'link'));
fs.mkdirSync(path.join(outside, 'open'), { mode: 0o755 });
fs.chmodSync(path.join(outside, 'open'), 0o755);

test.each([
  ['in the data dir', path.join(root, 'side.jsonl'), 'inside the data dir'],
  ['in the data dir through a link', path.join(outside, 'link', 'side.jsonl'), 'inside the data dir'],
  ['in a folder open to others', path.join(outside, 'open', 'side.jsonl'), 'closed to other users'],
])('a side file %s is refused', async (_name, side, says) => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', side));
  expect(out).toContain(says);
  expect([code, fs.existsSync(side), fs.existsSync(`${side}.partial`)]).toEqual([1, false, false]);
  expect(await sharedRows()).toEqual(before);
});
