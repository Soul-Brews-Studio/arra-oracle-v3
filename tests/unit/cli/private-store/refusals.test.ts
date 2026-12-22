// More of what the `private-store` commands refuse (#3436): a foreign row, a collection too large to read whole, two shared
// stores that the undo could not tell apart, and a backup while something else holds the store's lock.
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { apply, cli, names, seedNotes, seedShared, shared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { folderOf, local, root } from '@tests/_support/private-live-kit.ts';
import { vectorOf } from '@tests/_support/private-store-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const IDS = names('relic', 6);
seedNotes('relic', IDS);
await seedShared(IDS.map((id) => ({ id, space: 'relic' })));
const before = await sharedRows();
const dir = tempDir('private-refusals-');
expect((await cli(apply('fill', 'relic'))).code).toBe(0);
afterAll(async () => { await closeLanceStores(); await local.stop(); });
const config = path.join(root, 'vector-server.json');

test('a shared collection with more rows than --max-rows is not read, and nothing is removed', async () => {
  const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'side'), '--max-rows', '5'));
  expect([code, out.includes('more than --max-rows 5')]).toEqual([1, true]);
  expect([await sharedRows(), fs.existsSync(path.join(dir, 'side'))]).toEqual([before, false]);
});

test('two shared stores with a collection of one name: nothing is removed', async () => {
  const good = fs.readFileSync(config, 'utf8'), parsed = JSON.parse(good);
  const other = path.join(root, 'lancedb-other');
  fs.cpSync(shared.lance, other, { recursive: true });
  parsed.collections.three = { ...parsed.collections.two, dataPath: other };
  fs.writeFileSync(config, JSON.stringify(parsed));
  try {
    const { code, out } = await cli(apply('move-old-rows', 'relic', '--side-file', path.join(dir, 'side')));
    expect([code, out.includes('could not tell them apart')]).toEqual([1, true]);
  } finally { fs.writeFileSync(config, good); }
  expect([await sharedRows(), fs.existsSync(path.join(dir, 'side'))]).toEqual([before, false]);
});

test('a backup waits while the store\'s lock is held', async () => {
  const lock = new Database(path.join(folderOf('relic'), 'change.lock'), { create: true });
  lock.exec('BEGIN IMMEDIATE');
  let done = false;
  const running = cli(apply('backup', 'relic', '--to', path.join(dir, 'copy'))).then((result) => { done = true; return result; });
  await Bun.sleep(500);
  expect([done, fs.existsSync(path.join(dir, 'copy.partial'))]).toEqual([false, false]);
  lock.close();
  expect((await running).code).toBe(0);
});

test('a row of another space in the store stops fill, status and backup', async () => {
  const db = await lancedb.connect(folderOf('relic')), table = await db.openTable('private_docs');
  await table.add([{ id: 'theirs', vector: vectorOf('theirs'), metadata: JSON.stringify({ tenant_id: 'cedar' }) }]);
  db.close();
  for (const argv of [apply('fill', 'relic'), ['status', '--space', 'relic'], apply('backup', 'relic', '--to', path.join(dir, 'with-theirs'))]) {
    const { code, out } = await cli(argv);
    expect([argv[0], code, out.includes('a row that is not of this space')]).toEqual([argv[0], 1, true]);
  }
  expect(fs.existsSync(path.join(dir, 'with-theirs'))).toBe(false);
});
