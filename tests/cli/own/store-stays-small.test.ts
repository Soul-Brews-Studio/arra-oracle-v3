/** The store of the vectors does not grow with the questions, is not written anew for one, and has no second copy left after a reading. */
import { afterAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { isMuch } from '@/own/keep-small.ts';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), MB = 1024 * 1024;
afterAll(() => embedder.stop());

const store = (own: OwnArra): string => {
  const all = path.join(dataDir(own), 'lancedb');
  return path.join(all, fs.readdirSync(all).find((name) => name.endsWith('.lance'))!);
};
const files = (own: OwnArra) => fs.readdirSync(path.join(store(own), 'data')).sort();
const versions = (own: OwnArra) => fs.readdirSync(path.join(store(own), '_versions')).length;
const size = (own: OwnArra) =>
  (fs.readdirSync(store(own), { recursive: true }) as string[]).reduce((sum, name) => sum + fs.statSync(path.join(store(own), name)).size, 0);
async function vectors(own: OwnArra): Promise<number> {
  const db = await (await import('@lancedb/lancedb')).connect(path.dirname(store(own)));
  try { return await (await db.openTable(path.basename(store(own), '.lance'))).countRows(); } finally { db.close(); }
}
/** 1,500 notes: about 2.6 MB of vectors, in portions of 256. */
const MANY = 1500;
async function withNotes(name: string): Promise<OwnArra> {
  const own = ownArra(`small-${name}`, { embedder: embedder.url });
  for (let n = 0; n < MANY; n++) own.put(`notes/${n % 2 ? 'odd' : 'even'}/n${n}.md`, `Duck number${n} lays eggs near pond${n}.\n`);
  expect((await own.arra(['notes'])).code).toBe(0);
  return own;
}

test('questions with a changed note each: the big file is not written anew, and little comes to it', async () => {
  const own = await withNotes('asks'), big = files(own), before = size(own);
  expect(before).toBeGreaterThan(2 * MB);
  for (let n = 0; n < 8; n++) {
    own.put(`notes/even/n${n * 2}.md`, `The heron number${n} sleeps in tree${n}.\n`);
    const { out } = await own.arra([`where does the heron number${n} sleep`]);
    expect(out).toContain(`tree${n}`);
  }
  expect(files(own)).toEqual(expect.arrayContaining(big));
  expect(files(own).length).toBeGreaterThan(big.length);
  expect(size(own) - before).toBeLessThan(MB / 2);
  expect(await vectors(own)).toBe(MANY);
}, 120_000);

test('many small files: the next typed arra makes one of them, and no copy stays', async () => {
  const own = await withNotes('typed'), db = await (await import('@lancedb/lancedb')).connect(path.dirname(store(own)));
  const table = await db.openTable(path.basename(store(own), '.lance')), [one] = await table.query().limit(1).toArray(), row = { ...one, vector: [...one.vector] };
  for (let n = 0; n < 40; n++) await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute([row]);
  db.close();
  expect(files(own).length).toBeGreaterThan(40);
  expect((await own.arra([])).code).toBe(0);
  expect([files(own).length, versions(own), await vectors(own)]).toEqual([1, 1, MANY]);
  const once = files(own);
  await own.arra([]);
  expect(files(own)).toEqual(once); // nothing to do: nothing is written
}, 120_000);

test('half of the notes forgotten: their vectors leave the disk', async () => {
  const own = await withNotes('forgotten'), before = size(own);
  fs.renameSync(path.join(own.home, 'notes/odd'), path.join(own.home, 'odd'));
  expect((await own.arra(['again'])).code).toBe(0);
  expect(await vectors(own)).toBe(MANY / 2);
  expect(size(own)).toBeLessThan(before * 0.7);
  expect([files(own).length, versions(own)]).toEqual([1, 1]);
}, 120_000);

test('what is much', () => {
  const lies = { parts: 3, rows: 900, gone: 0, bytes: 100 * MB, onDisk: 101 * MB };
  expect(isMuch(lies, 32)).toBe(false);
  expect(isMuch({ ...lies, parts: 33 }, 32)).toBe(true);
  expect(isMuch({ ...lies, gone: 100 }, 32)).toBe(false);
  expect(isMuch({ ...lies, gone: 101 }, 32)).toBe(true);
  expect(isMuch({ ...lies, onDisk: 200 * MB }, 32)).toBe(true); // somebody was stopped between merging and the end
});

test('a question that is reading while it is merged gets its answer', async () => {
  const own = await withNotes('reading'), all = path.dirname(store(own)), name = path.basename(store(own), '.lance');
  const lance = await import('@lancedb/lancedb'), db = await lance.connect(all), other = await lance.connect(all);
  const table = await db.openTable(name), reading = await other.openTable(name), [one] = await table.query().limit(1).toArray();
  for (let n = 0; n < 40; n++) await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute([{ ...one, vector: [...one.vector] }]);
  await reading.checkoutLatest();
  const typed = own.start([]);
  while (!(await table.listVersions()).some(({ version }) => version > 47)) await Bun.sleep(5); // it is merged now
  expect((await reading.query().select(['id', 'vector']).toArray()).length).toBe(MANY); // still at the version of before
  expect(await typed.exited).toBe(0);
  expect(versions(own)).toBe(1);
  db.close(); other.close();
}, 60_000);
