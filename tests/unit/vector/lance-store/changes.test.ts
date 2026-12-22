// The one step that changes a private table (#3436): whose rows, one writer at a time across processes, and nothing left on disk.
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import * as lancedb from '@lancedb/lancedb';
import { closeLanceStores, modelRecordPath } from '@/vector/lance-store.ts';
import { changePrivateStore, PRIVATE_COLLECTION, privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, embedAnswer, errorOf, fakeEmbedder, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder(), FOREIGN = 'the vector store holds a row that is not of this space';
let dir = '', undo = () => {};
beforeEach(() => { ({ dir, undo } = relicOn(local.url)); local.asked.length = 0; });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

const texts = (all: Record<string, string>) => Object.entries(all).map(([id, text]) => ({ id, text }));
async function change(write: Record<string, string>, gone: string[] = [], stale: string[] = []): Promise<string[]> {
  let done: string[] = [];
  await asRelic(() => changePrivateStore('relic', { texts: texts(write), gone, still: (ids) => new Set(ids.filter((id) => !stale.includes(id))), done: (ids) => { done = ids; } }));
  return done.sort();
}
const ids = async (text = 'any', limit = 500) => (await asRelic(async () => (await privateStoreFor('relic')).search(text, limit))).map((hit) => hit.id).sort();
const filesWith = (bytes: string) => fs.readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && fs.readFileSync(path.join(entry.parentPath, entry.name)).includes(bytes)).length;

test('the first write makes the folders, the model record and the table; no text is kept', async () => {
  expect(await change({ a: 'made-up secret-word amber' })).toEqual(['a']);
  for (const folder of [dir, path.dirname(dir)]) expect(fs.statSync(folder).mode & 0o777).toBe(0o700);
  expect(JSON.parse(fs.readFileSync(modelRecordPath(dir, PRIVATE_COLLECTION), 'utf8'))).toEqual({ model: 'fake-embed', dimensions: 768 });
  expect(filesWith('secret-word')).toBe(0);
  expect(await ids()).toEqual(['a']);
});

test('a write replaces its row, a removal takes it out, also of the old versions, and a quote in an id is an id', async () => {
  await change(Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`made-up-${i}-id`, `text ${i}`])));
  await change({ 'made-up-7-id': 'changed amber', "o'brien": 'text' });
  expect(await ids()).toHaveLength(301);
  expect(await change({}, ['made-up-9-id', "o'brien", 'never-there'])).toEqual(['made-up-9-id', 'never-there', "o'brien"]);
  expect(await ids()).toHaveLength(299);
  expect([filesWith('made-up-9-id'), filesWith("o'brien"), filesWith('made-up-8-id') > 0]).toEqual([0, 0, true]);
  expect((await asRelic(async () => (await privateStoreFor('relic')).search('changed amber', 1)))[0]!.id).toBe('made-up-7-id');
});

test('an id that changed while its text was embedded is left out and not marked done', async () => {
  expect(await change({ a: 'one', b: 'two' }, [], ['a'])).toEqual(['b']);
  expect(await ids()).toEqual(['b']);
});

test('a row of another space is an error for a read, a write and a removal, and stays as it is', async () => {
  await seedStore(dir, [{ id: 'mine', text: 'made-up amber' }, { id: 'theirs', text: 'their amber', tenant: 'cedar' }]);
  const messages = [await errorOf(() => ids()), await errorOf(() => change({ theirs: 'mine now' })), await errorOf(() => change({}, ['theirs']))].map((error) => error.message);
  expect(messages).toEqual([FOREIGN, FOREIGN, FOREIGN]);
  const db = await lancedb.connect(dir), table = await db.openTable(PRIVATE_COLLECTION);
  expect(await table.countRows(`metadata LIKE '%cedar%'`)).toBe(1);
  db.close();
});

test('a write waits for another process that holds the lock, and goes on when that process dies', async () => {
  await change({ a: 'one' });
  const holder = Bun.spawn(['bun', '-e', `const { Database } = await import('bun:sqlite'); const d = new Database(${JSON.stringify(path.join(dir, 'change.lock'))}); d.exec('BEGIN IMMEDIATE'); console.log('held'); await Bun.sleep(60000);`], { stdout: 'pipe' });
  await holder.stdout.getReader().read();
  let finished = false;
  const waiting = change({ b: 'two' }).then(() => { finished = true; });
  await Bun.sleep(200);
  expect(finished).toBe(false);
  holder.kill('SIGKILL');
  await waiting;
  expect(await ids()).toEqual(['a', 'b']);
});

test('writes at the same moment all arrive', async () => {
  await Promise.all(Array.from({ length: 6 }, (_, i) => change({ [`n${i}`]: `text ${i}` })));
  expect(await ids()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
});

test('a first write that was cut off is started again; another model is refused', async () => {
  fs.mkdirSync(path.join(dir, `${PRIVATE_COLLECTION}.lance`, 'data'), { recursive: true, mode: 0o700 });
  fs.writeFileSync(modelRecordPath(dir, PRIVATE_COLLECTION), JSON.stringify({ model: 'older-model', dimensions: 768 }));
  await change({ a: 'one' });
  expect(await ids()).toEqual(['a']);
  process.env.ORACLE_PRIVATE_EMBED_MODEL = 'newer-model';
  expect((await errorOf(() => change({ b: 'two' }))).message).toBe('the vector store was made with another model');
});

test('a removal where no store was ever made is done, and makes no folder', async () => {
  expect(await change({}, ['a'])).toEqual(['a']);
  expect(fs.existsSync(path.dirname(dir))).toBe(false);
});

test('folders open to others are refused before anything is written', async () => {
  fs.mkdirSync(dir, { recursive: true, mode: 0o755 });
  fs.chmodSync(dir, 0o755);
  expect((await errorOf(() => change({ a: 'one' }))).message).toBe('the vector folder is not safe to open');
  expect(fs.readdirSync(dir)).toEqual([]);
});

test('no change without the mark, and nothing is embedded', async () => {
  const work = () => changePrivateStore('relic', { texts: texts({ a: 'one' }), gone: [], still: (all) => new Set(all), done: () => {} });
  expect((await errorOf(work)).message).toBe('the space was not opened with its token');
  expect([local.asked, fs.existsSync(dir)]).toEqual([[], false]);
});

test('the space is switched off while its text is embedded: nothing is written', async () => {
  local.answer = (input) => { delete process.env.ORACLE_PRIVATE_VECTOR_SPACES; return embedAnswer(input, null as never); };
  try { expect((await errorOf(() => change({ a: 'one' }))).message).toContain('not switched on'); } finally { local.answer = embedAnswer; }
  expect(fs.existsSync(dir)).toBe(false);
});
