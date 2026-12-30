/** What a vector table is made of: numbers of two bytes where that is asked for, and vectors as long as those that come. */
import { afterEach, expect, test } from 'bun:test';
import { LanceDBAdapter } from '@/vector/adapters/lancedb.ts';
import { HALF_FLOATS, halfFloat } from '@/vector/adapters/lancedb-table.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const NAME = 'ARRA_VECTOR_FLOATS', before = process.env[NAME];
const say = (floats?: string) => { if (floats === undefined) delete process.env[NAME]; else process.env[NAME] = floats; };
afterEach(() => say(before));
const vector = (seed: number, length: number) => { const v = Array.from({ length }, (_, n) => Math.sin(seed * 7.3 + n * (seed + 1))), size = Math.hypot(...v); return v.map((x) => x / size); };
const docs = (from: number, to: number, length = 64) =>
  Array.from({ length: to - from }, (_, n) => ({ id: `d${from + n}`, document: `text ${from + n}`, metadata: { n }, vector: vector(from + n, length) }));
const open = (dir: string) => new LanceDBAdapter('notes', dir, { name: 'made up', dimensions: 64, embed: async () => { throw new Error('not asked'); } } as never);
async function made(dir: string): Promise<string> {
  const lance = await import('@lancedb/lancedb'), db = await lance.connect(dir), { type } = (await (await db.openTable('notes')).schema()).fields.find((field) => field.name === 'vector')!;
  db.close();
  return String(type);
}
const nearest = async (store: LanceDBAdapter, length = 64) => Promise.all([3, 7, 12].map(async (seed) => (await store.queryByVector(vector(seed, length), 8)).ids));

test('each number becomes the nearest half float, and is stored as that one', async () => {
  const some = [0.12499, -0.12499, 0.49999, 0.2499999, 1, 0, -0.0001, 2 ** -14, 6.1e-5, 1e-6, 3e-8, 1e-9, ...Array.from({ length: 100_000 }, (_, n) => Math.sin(n * 7.3) * 10 ** -(n % 7))];
  const nearest = [...new Float16Array(some)];
  expect(some.findIndex((x, n) => halfFloat(x) !== nearest[n]! && halfFloat(x) + nearest[n]! !== 0)).toBe(-1);
  say(HALF_FLOATS[NAME]);
  const store = open(tempDir('floats-numbers-')), row = (id: string, from: number) => ({ id, document: id, metadata: {}, vector: some.slice(from, from + 64) });
  await store.replaceDocuments([row('a', 0)]);
  await store.addDocuments([row('b', 64)]);
  const { ids, embeddings } = await store.getAllEmbeddings();
  for (const [id, from] of [['a', 0], ['b', 64]] as const) expect(embeddings[ids.indexOf(id)]!.map((x) => x + 0)).toEqual(nearest.slice(from, from + 64).map((x) => x + 0));
  await store.close();
});

test('half: a new table has it, also when it is filled anew and added to, and the nearest are those of full numbers', async () => {
  const ids: string[][][] = [];
  for (const [floats, type] of [[undefined, 'Float32'], [HALF_FLOATS[NAME], 'Float16']] as const) {
    say(floats);
    const dir = tempDir('floats-'), store = open(dir);
    await store.replaceDocuments(docs(0, 10));
    await store.addDocuments(docs(8, 40));
    expect([await made(dir), (await store.getStats()).count]).toEqual([`FixedSizeList[64]<${type}>`, 40]);
    const { embeddings } = await store.getAllEmbeddings();
    expect(embeddings.every((one) => one.length === 64 && Math.abs(Math.hypot(...one) - 1) < 1e-3)).toBe(true);
    ids.push(await nearest(store));
    await store.close();
  }
  expect(ids[1]).toEqual(ids[0]!);
});

test('a table of before stays as it is, and is read and written', async () => {
  say(undefined);
  const dir = tempDir('floats-old-'), old = open(dir);
  await old.replaceDocuments(docs(0, 20));
  await old.close();
  say(HALF_FLOATS[NAME]);
  const store = open(dir);
  await store.addDocuments(docs(20, 30));
  expect([await made(dir), (await store.queryByVector(vector(25, 64), 1)).ids]).toEqual(['FixedSizeList[64]<Float32>', ['d25']]);
  await store.close();
});

test.each([[undefined, 32], [undefined, 96], [HALF_FLOATS[NAME], 32], [HALF_FLOATS[NAME], 96]] as const)('floats %s: vectors of %i numbers come where 64 were expected, and none is cut or filled up', async (floats, length) => {
  say(floats);
  const dir = tempDir('floats-length-'), store = open(dir);
  await store.replaceDocuments(docs(0, 10, length));
  await store.addDocuments(docs(10, 20, length));
  expect(await made(dir)).toBe(`FixedSizeList[${length}]<${floats ? 'Float16' : 'Float32'}>`);
  expect((await store.queryByVector(vector(13, length), 1)).ids).toEqual(['d13']);
  expect((await store.getAllEmbeddings()).embeddings.every((one) => one.length === length && one.every((n) => n !== null && Number.isFinite(n)))).toBe(true);
  await store.close();
});
