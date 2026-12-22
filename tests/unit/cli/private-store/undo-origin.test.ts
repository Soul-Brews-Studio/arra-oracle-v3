// The undo writes only into the store the rows were copied from (engine, name, real place, model) and makes no table (#3436).
import { Database } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { apply, cli, names, seedNotes, seedShared, shared, sharedRows } from '@tests/_support/private-cli-kit.ts';
import { local, root } from '@tests/_support/private-live-kit.ts';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const RELIC = names('relic', 2);
seedNotes('relic', RELIC);
await seedShared(RELIC.map((id) => ({ id, space: 'relic' })));
const before = await sharedRows();
const elsewhere = tempDir('private-elsewhere-');
const side = path.join(tempDir('private-origin-'), 'side.jsonl');
const config = path.join(root, 'vector-server.json'), asMoved = fs.readFileSync(config, 'utf8');
afterAll(async () => { fs.writeFileSync(config, asMoved); await closeLanceStores(); await local.stop(); });
expect((await cli(apply('move-old-rows', 'relic', '--side-file', side))).code).toBe(0);

const tables = (file: string) => {
  const db = new Database(file);
  const found = db.query("SELECT name FROM sqlite_master WHERE name LIKE 'made_up%'").all().length;
  db.close();
  return found;
};
const reconfigure = (key: 'one' | 'two', change: Record<string, string>) => {
  const next = JSON.parse(asMoved);
  Object.assign(next.collections[key], change);
  fs.writeFileSync(config, JSON.stringify(next));
};
async function refused(says: string) {
  for (const argv of [['undo-move', '--space', 'relic', '--side-file', side], apply('undo-move', 'relic', '--side-file', side)]) {
    const { code, out } = await cli(argv);
    expect(out).toContain(says);
    expect(out).not.toContain('copied back');
    expect(code).toBe(1);
  }
  fs.writeFileSync(config, asMoved);
}

test('the same name in another file: refused, and the file gets nothing', async () => {
  const other = path.join(elsewhere, 'other.db');
  new Database(other).close();
  reconfigure('one', { dataPath: other });
  await refused('not configured here as it was copied from');
  expect(tables(other)).toBe(0);
});

test('the same name in another folder: refused, and the folder gets nothing', async () => {
  const other = path.join(elsewhere, 'other-lance');
  fs.mkdirSync(other);
  reconfigure('two', { dataPath: other });
  await refused('not configured here as it was copied from');
  expect(fs.readdirSync(other)).toEqual([]);
});

test('another model under the same name: refused', async () => {
  reconfigure('one', { model: 'another-fake-embed' });
  await refused('not configured here as it was copied from');
});

test('a collection that is gone is not made again', async () => {
  const table = path.join(shared.lance, 'made_up_two.lance'), kept = path.join(elsewhere, 'kept.lance');
  fs.renameSync(table, kept);
  await refused('the undo makes none');
  expect(fs.existsSync(table)).toBe(false);
  fs.renameSync(kept, table);
});

test('with the place as it was, the rows come back', async () => {
  expect((await cli(apply('undo-move', 'relic', '--side-file', side))).code).toBe(0);
  expect(await sharedRows()).toEqual(before);
});
