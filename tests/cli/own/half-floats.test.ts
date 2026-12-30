/** The vectors of an own arra take half the room. One from before keeps working as it is, and gets them with `arra again`, without asking the embedder for them. */
import { afterAll, expect, test } from 'bun:test';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), NOTES = 30;
afterAll(() => embedder.stop());
const table = async <T>(own: OwnArra, work: (one: any, db: any, name: string) => Promise<T>): Promise<T> => {
  const lance = await import('@lancedb/lancedb'), db = await lance.connect(path.join(dataDir(own), 'lancedb')), name = (await db.tableNames())[0]!;
  try { return await work(await db.openTable(name), db, name); } finally { db.close(); }
};
const floats = (own: OwnArra) => table(own, async (one) => String((await one.schema()).fields.find((field: { name: string }) => field.name === 'vector').type));

test('a new one has them; one of full floats is searched and added to, and again changes it over', async () => {
  const own = ownArra('half-floats', { embedder: embedder.url }), ask = async () => Promise.all(['eggs near pond2 and barn4', 'number17'].map(async (q) => (await own.arra([q])).out));
  for (let n = 1; n <= NOTES; n++) own.put(`notes/n${n}.md`, `Duck number${n} lays eggs near pond${n % 7} and barn${n % 5}.\n`);
  await own.arra(['notes']);
  expect(await floats(own)).toBe('FixedSizeList[768]<Float16>');
  const answers = await ask();

  await table(own, async (one, db, name) => { // as an arra of before made it
    const rows = (await one.query().toArray()).map((row: any) => ({ id: row.id, text: row.text, metadata: row.metadata, vector: [...row.vector] }));
    await db.createTable(name, rows, { mode: 'overwrite' });
  });
  expect(await floats(own)).toBe('FixedSizeList[768]<Float32>');
  expect(await ask()).toEqual(answers);
  own.put('notes/new.md', 'The goose sleeps in the chapel.\n');
  expect((await own.arra(['who sleeps in the chapel'])).out).toContain('The goose sleeps');
  expect(await floats(own)).toBe('FixedSizeList[768]<Float32>');

  const from = embedder.given.length;
  expect((await own.arra(['again'])).code).toBe(0);
  expect(embedder.given.length - from).toBeLessThanOrEqual(8);
  expect([await floats(own), await table(own, (one) => one.countRows())]).toEqual(['FixedSizeList[768]<Float16>', NOTES + 1]);
  expect(await ask()).toEqual(answers);
}, 60_000);
