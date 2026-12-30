// A store answers as if the old vectors of removed copies were not in it any more (src/vector/removed-copies.ts), whoever asks and by whatever method.
// With real stores of both engines: the old ones are nearest to the question, so a short answer would be an empty one. What stands beside the words
// of a note that has such an id again is what its row says now, not what the store was given with them.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { clear, dbMod, seed } from '@tests/_support/move-notes-kit.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { noteVectorsToRemove } from '@/indexer/vectors-to-remove.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import type { VectorStoreAdapter } from '@/vector/adapter.ts';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { SqliteVecAdapter } from '@/vector/adapters/sqlite-vec.ts';
import { guardSharedStore, isSharedVectorRefusal, wholeStore } from '@/vector/shared-vector-guard.ts';

const { sqlite } = dbMod, PRIVATE = process.env.ORACLE_PRIVATE_SPACES!, two = (n: number) => String(n).padStart(2, '0');
/** The smaller the number in a text, the nearer it is to number 0. */
const embedder = { name: 'fake', dimensions: 3, embed: async (texts: string[]) => texts.map((text) => [1, Number(/\d+/.exec(text)![0]) / 100, 0]) } as never;
const some = (n: number, id: (at: string) => string, text: (at: string) => string, from = 1, beside: Record<string, string> = {}) => Array.from({ length: n }, (_, i) => ({ id: id(two(from + i)), document: text(two(from + i)), metadata: { type: 'learning', ...beside } }));
/** Of the private note whose copy had the id. */
const THEN = { source_file: 'ψ/memory/mossgate.md', concepts: '["mossgate"]', project: 'github.com/acme/mossgate', tenant_id: 'default' };
const GONE = some(30, (at) => `gone_${at}`, (at) => `mossgate ${at}`), AGAIN = some(2, (at) => `again:entity:${at}`, (at) => `mossgate ${at}`, 31);
const OPEN = some(20, (at) => `open_${at}`, (at) => `harbor ${at}`, 40), ITS = some(1, () => 'again', () => 'harbor 39 at noon', 1, THEN), ALL = [...GONE, ...AGAIN, ...ITS, ...OPEN], idsOf = (docs: typeof ALL) => docs.map(({ id }) => id);
/** By its row. */
const NOW = { type: 'learning', source_file: 'ψ/memory/again.md', concepts: '["seeded"]', tenant_id: 'default' };
beforeEach(() => {
  clear(); seed({ id: 'again', sourceFile: 'ψ/memory/again.md', createdBy: 'indexer', content: 'harbor 39 at noon' });
  noteVectorsToRemove(sqlite, [...idsOf(GONE), 'again']);
});
afterEach(() => { process.env.ORACLE_PRIVATE_SPACES = PRIVATE; });

const STORES: Record<string, () => VectorStoreAdapter> = {
  'sqlite-vec': () => new SqliteVecAdapter('notes', path.join(tempDir('arra-removed-'), 'vectors.db'), embedder),
  LanceDB: () => new LanceDBAdapter('notes', tempDir('arra-removed-'), embedder),
};
for (const [engine, make] of Object.entries(STORES)) test(`${engine}: none of the old ones comes, and there are as many as were asked for`, async () => {
  const raw = make(), store = guardSharedStore(raw), good = [...idsOf(ITS), ...idsOf(OPEN)];
  await store.connect(); await store.ensureCollection(); await store.addDocuments(ALL);
  try {
    expect((await raw.query('question 00', 5)).ids).toEqual(idsOf(GONE).slice(0, 5));
    for (const answer of [await store.query('question 00', 5), await store.query('question 00', 5, { type: 'learning' }), await store.queryByVector!([1, 0, 0], 5)]) {
      expect(answer.ids).toEqual(good.slice(0, 5));
      expect(answer.documents).toEqual([...ITS, ...OPEN].slice(0, 5).map(({ document }) => document));
      expect([answer.distances.length, answer.metadatas]).toEqual([5, [NOW, ...OPEN.slice(0, 4).map(({ metadata }) => metadata)]]);
    }
    const asked = ['question 00', 20, { project: THEN.project }] as const; // nor does a filter say it
    expect([(await raw.query(...asked)).ids, (await store.query(...asked)).ids]).toEqual([['again'], []]);
    expect((await store.query('question 00', 21)).ids).toEqual(good);
    expect((await store.query('question 00', 500)).ids).toEqual(good);
    expect((await store.queryById('open_40', 4)).ids.filter((id) => !good.includes(id))).toEqual([]);
    expect((await store.queryById('again', 4)).ids).toHaveLength(4);
    for (const id of ['gone_01', 'again:entity:31']) await expect(store.queryById(id, 4)).rejects.toThrow(`No embedding found for document: ${id}`);
    const all = await store.getAllEmbeddings!(1000);
    expect([[...all.ids].sort(), all.embeddings.length, all.metadatas.length, all.metadatas[all.ids.indexOf('again')]]).toEqual([[...good].sort(), good.length, good.length, NOW]);
    expect((await store.getAllEmbeddings!()).ids).toHaveLength(good.length);
    expect((await wholeStore(store).getAllEmbeddings!(1000)).ids).toHaveLength(ALL.length); // for whoever takes them out
    expect(isSharedVectorRefusal(await runWithTenant('relic', async () => wholeStore(store)).then(() => null, (error: unknown) => error))).toBe(true);
    const by = await store.getDocumentsByIds!(['gone_01', "it's", 'again']);
    expect(Object.fromEntries(by.ids.map((id, i) => [id, [by.documents[i], by.metadatas[i]]]))).toEqual({ gone_01: ['mossgate 01', { type: 'learning' }], again: ['harbor 39 at noon', { type: 'learning', ...THEN }] });
    expect(await store.getDocumentsByIds!([])).toEqual({ ids: [], documents: [], metadatas: [] });
  } finally { await store.close(); }
}, 30_000);

/** A store that gives what is asked of it and writes down the question. */
function made(docs = ALL, documents = true) {
  const asked: unknown[][] = [];
  const answer = (limit = docs.length) => { const part = docs.slice(0, limit); return { ids: idsOf(part), distances: part.map(() => 0), metadatas: part.map(({ metadata }) => metadata), ...(documents ? { documents: part.map(({ document }) => document) } : {}) }; };
  return { asked, store: guardSharedStore({ query: async (...args: unknown[]) => { asked.push(args); return answer(args[1] as number); } } as unknown as VectorStoreAdapter) };
}
test('it asks for more only as long as the store has more, and with the rest of the question as it was', async () => {
  const { store, asked } = made(), where = { type: 'learning' };
  expect((await store.query('q', 5, where)).ids).toEqual(['again', ...idsOf(OPEN).slice(0, 4)]);
  expect(asked).toEqual([['q', 5, where], ['q', 20, where], ['q', 80, where]]);
  const few = made([...GONE.slice(0, 3), ...OPEN.slice(0, 3)]);
  expect([(await few.store.query('q', 5)).ids, few.asked.map(([, limit]) => limit)]).toEqual([idsOf(OPEN).slice(0, 3), [5, 20]]);
  const many = made(some(1500, (at) => `gone_01__chunk_${at}`, () => 'mossgate'));
  expect([(await many.store.query('q', 5)).ids, many.asked.map(([, limit]) => limit)]).toEqual([[], [5, 20, 80, 320, 1000]]);
});
test('an entity has the name the store has for it, not the one its id is made of', async () => {
  const { store } = made(some(1, () => 'again:entity:harbor-39', () => 'harbor 39', 1, THEN));
  expect((await store.query('q', 5)).metadatas).toEqual([{ entity: 'harbor 39', source_doc_id: 'again', tenant_id: 'default', type: 'entity' }]);
});
test('a store that does not say its words gives none of an id that is written down', async () => {
  expect((await made(ALL, false).store.query('q', 60)).ids).toEqual(idsOf(OPEN));
});
test('without a private space the database of the notes is not even opened: a program may have only the store', () => {
  const asks = (spaces: string) => {
    const dir = tempDir('arra-only-a-store-'), script = "const { guardSharedStore } = await import('@/vector/shared-vector-guard.ts'); console.log((await guardSharedStore({ query: async () => ({ ids: ['x'] }) }).query('q', 5)).ids.join())";
    const child = Bun.spawnSync([process.execPath, '-e', script], { cwd: path.resolve(import.meta.dir, '../../..'), env: { ...process.env, NODE_ENV: 'development', ORACLE_DB_PATH: '', ORACLE_DATA_DIR: dir, ORACLE_PRIVATE_SPACES: spaces } });
    return [child.stdout.toString().trim().split('\n').at(-1), fs.existsSync(path.join(dir, 'oracle.db'))];
  };
  expect([asks(''), asks('relic')]).toEqual([['x', false], ['x', true]]);
});
test('nothing written down, or no private space: the answer of the store as it is, asked once', async () => {
  for (const nothing of [() => clear(), () => { process.env.ORACLE_PRIVATE_SPACES = ''; }]) {
    clear(); noteVectorsToRemove(sqlite, idsOf(GONE)); nothing();
    const { store, asked } = made();
    expect([(await store.query('q', 5)).ids, asked]).toEqual([idsOf(GONE).slice(0, 5), [['q', 5]]]);
    process.env.ORACLE_PRIVATE_SPACES = PRIVATE;
  }
});
