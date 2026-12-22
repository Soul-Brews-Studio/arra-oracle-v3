// The general opener asks for no token, so it never opens a place inside the private root, whatever the way there (#3436).
import { afterAll, afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { closeLanceStores, lanceStoreFor, modelRecordPath } from '@/vector/lance-store.ts';
import { PrivateEmbedder } from '@/vector/private-embedder.ts';
import { PRIVATE_COLLECTION, privateStoreFor } from '@/vector/private-store.ts';
import { asRelic, errorOf, fakeEmbedder, MODEL, relicOn, seedStore } from '@tests/_support/private-store-kit.ts';

const local = fakeEmbedder();
let dir = '', data = '', undo = () => {};
beforeEach(async () => { ({ dir, undo } = relicOn(local.url)); data = process.env.ORACLE_DATA_DIR!; await seedStore(dir, [{ id: 'n1', text: 'made-up amber' }]); });
afterEach(async () => { await closeLanceStores(); undo(); });
afterAll(local.stop);

const open = (at: string, collection = PRIVATE_COLLECTION) => lanceStoreFor({ dir: at, collection, model: MODEL, embedder: new PrivateEmbedder(local.url, MODEL) });
const refused = async (at: string, collection?: string) => expect((await errorOf(() => open(at, collection))).message).toBe('the vector folder is not safe to open');

test('by its path, with dots, in another case, or inside a request that has the mark', async () => {
  await refused(dir);
  await refused(`${data}/private-vectors/../private-vectors/./relic`);
  await refused(path.relative(process.cwd(), dir));
  if (fs.existsSync(dir.toUpperCase())) await refused(path.join(data, 'PRIVATE-VECTORS', 'Relic'));
  expect((await errorOf(() => asRelic(() => open(dir)))).message).toBe('a private space does not use a shared vector store');
});

test('also while the private layer has it open: the cache is no way in', async () => {
  expect(await asRelic(async () => (await privateStoreFor('relic')).count())).toBe(1);
  await refused(dir);
});

test('through a link to the space, to the root, or to the table alone', async () => {
  fs.symlinkSync(dir, path.join(data, 'to-space'));
  await refused(path.join(data, 'to-space'));
  fs.symlinkSync(path.dirname(dir), path.join(data, 'to-root'));
  await refused(path.join(data, 'to-root', 'relic'));
  const shared = path.join(data, 'shared');
  fs.mkdirSync(shared);
  fs.symlinkSync(path.join(dir, `${PRIVATE_COLLECTION}.lance`), path.join(shared, 'docs.lance'));
  fs.writeFileSync(modelRecordPath(shared, 'docs'), JSON.stringify({ model: MODEL, dimensions: 768 }));
  await refused(shared, 'docs');
});

test('through a collection name that holds a path', async () => {
  for (const name of [`private-vectors/relic/${PRIVATE_COLLECTION}`, `../${PRIVATE_COLLECTION}`, '..', '', 'a.b', 'a\\b']) await refused(data, name);
});

test('a folder swapped for a link into the root after opening is refused on the next call', async () => {
  const shared = path.join(data, 'shared');
  await seedStore(shared, [], PRIVATE_COLLECTION, 0o755);
  const store = await open(shared);
  expect(await store.count()).toBe(0);
  fs.renameSync(shared, `${shared}-old`);
  fs.symlinkSync(dir, shared);
  expect((await errorOf(() => store.count())).message).toBe('the vector folder is not safe to open');
});

test('a shared folder may be readable by others, and may be a link to another place', async () => {
  const shared = path.join(data, 'shared');
  await seedStore(shared, [{ id: 's1', text: 'made-up birch' }], 'docs', 0o755);
  fs.symlinkSync(shared, path.join(data, 'other-disk'));
  expect(await (await open(shared, 'docs')).count()).toBe(1);
  expect(await (await open(path.join(data, 'other-disk'), 'docs')).count()).toBe(1);
});

test('the private root of another data dir, in any case', async () => {
  for (const [i, name] of ['private-vectors', 'Private-Vectors'].entries()) {
    const other = path.join(data, `old-${i}`, name, 'relic');
    await seedStore(other, [{ id: 'n2', text: 'made-up cedar' }]);
    await refused(other);
  }
});
