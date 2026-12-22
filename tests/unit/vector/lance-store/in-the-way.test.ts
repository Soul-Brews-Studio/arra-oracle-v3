// What stands at private_docs.lance before the first write (#3436): a link is never followed, and a table cut off before its
// first version is cleared, under the lock.
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { closeLanceStores } from '@/vector/lance-store.ts';
import { changePrivateStore, PRIVATE_COLLECTION, privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, errorOf, fakeEmbedder, relicOn } from '@tests/_support/private-store-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const local = fakeEmbedder();
let dir = '', table = '', undo = () => {};
beforeEach(() => { ({ dir, undo } = relicOn(local.url)); table = path.join(dir, `${PRIVATE_COLLECTION}.lance`); });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

async function change(write: Record<string, string>, gone: string[] = []): Promise<string[]> {
  let done: string[] = [];
  const texts = Object.entries(write).map(([id, text]) => ({ id, text }));
  await asRelic(() => changePrivateStore('relic', { texts, gone, still: (ids) => new Set(ids), done: (ids) => { done = ids; } }));
  return done.sort();
}
const ids = async () => (await asRelic(async () => (await privateStoreFor('relic')).search('any', 50))).map((hit) => hit.id).sort();
const files = (folder: string) => fs.readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
const filesWith = (bytes: string) => files(dir).filter((entry) => fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(bytes)).length;
const folders = () => fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

test('a link to an empty folder elsewhere: replaced by a table of our own, nothing is written through it', async () => {
  const outside = tempDir('elsewhere-');
  folders();
  fs.symlinkSync(outside, table);
  expect(await change({ a: 'made-up amber' })).toEqual(['a']);
  expect(files(outside)).toEqual([]);
  expect(fs.lstatSync(table).isDirectory()).toBe(true);
  expect(await ids()).toEqual(['a']);
});

test('a removal clears such a link too, and leaves where it led alone', async () => {
  const outside = tempDir('elsewhere-');
  fs.writeFileSync(path.join(outside, 'kept'), 'made-up');
  folders();
  fs.symlinkSync(outside, table);
  expect(await change({}, ['a'])).toEqual(['a']);
  expect(fs.existsSync(table)).toBe(false);
  expect(files(outside).map((entry) => entry.name)).toEqual(['kept']);
});

test('a link to a real table elsewhere is refused, and that table stays as it is', async () => {
  await change({ a: 'made-up amber' });
  const moved = path.join(tempDir('elsewhere-'), 'table');
  fs.renameSync(table, moved);
  fs.symlinkSync(moved, table);
  const before = files(moved).length;
  expect((await errorOf(() => change({ b: 'made-up fern' }))).message).toBe('the vector folder is not safe to open');
  expect(files(moved)).toHaveLength(before);
});

test('a first write cut off before its first version, then its note is removed: no file holds the id', async () => {
  await change({ 'made-up-cut-id': 'made-up amber' });
  await closeLanceStores();
  for (const name of fs.readdirSync(path.join(table, '_versions'))) fs.unlinkSync(path.join(table, '_versions', name));
  expect(filesWith('made-up-cut-id')).toBeGreaterThan(0);
  expect(await change({}, ['made-up-cut-id'])).toEqual(['made-up-cut-id']);
  expect(filesWith('made-up-cut-id')).toBe(0);
});

test('a staging file is no version: the first write is started again', async () => {
  folders();
  fs.mkdirSync(path.join(table, '_versions'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(path.join(table, '_versions', '18446744073709551614.manifest-made-up'), 'half');
  expect(await change({ a: 'made-up amber' })).toEqual(['a']);
  expect(await ids()).toEqual(['a']);
});

test('a file of that name is cleared as well', async () => {
  folders();
  fs.writeFileSync(table, 'made-up');
  expect(await change({ a: 'made-up amber' })).toEqual(['a']);
  expect(await ids()).toEqual(['a']);
});
