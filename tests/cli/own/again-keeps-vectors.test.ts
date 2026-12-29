/** `arra again` asks the embedder only for what is not known to come out the same. What it takes over answers as if all had been asked for anew. */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra, type OwnArra } from '@tests/_support/own-arra-kit.ts';
import { change, dataDir, look } from '@tests/_support/own-index.ts';

const embedder = madeUpEmbedder(), ONCE = 'this once', NOTES = 30;
afterAll(() => embedder.stop());
beforeEach(() => { embedder.down = false; delete embedder.refuses; });
const passages = () => embedder.given.filter((text) => text.startsWith('title: none | text: '));
/** The texts that were sent while this ran. The few of the check whether it is still the same model come first. */
async function sent(work: () => Promise<{ out: string; code: number }>) {
  const from = passages().length, { out, code } = await work();
  expect(code).toBe(0);
  return { out, texts: passages().slice(from) };
}
async function filled(name: string, many = NOTES): Promise<OwnArra> {
  const own = ownArra(name, { embedder: embedder.url });
  for (let n = 1; n <= many; n++) own.put(`notes/n${n}.md`, `Duck number${n} lays eggs near pond${n % 7} and barn${n % 5}.\n`);
  await own.arra(['notes']);
  return own;
}
const vectors = async (own: OwnArra) => {
  const lance = await import('@lancedb/lancedb'), db = await lance.connect(path.join(dataDir(own), 'lancedb')), table = await db.openTable((await db.tableNames())[0]!);
  const rows = (await table.query().toArray()).map((row) => [String(row.id), [...row.vector as Iterable<number>]] as const).sort(([a], [b]) => (a < b ? -1 : 1));
  db.close();
  return rows;
};
const CHECK = 8;

test('unchanged notes keep theirs, a changed and a new one are asked for, and answers and vectors are those of a full run', async () => {
  const own = await filled('keeps');
  own.put('notes/n3.md', 'Duck number3 moved to the lighthouse.\n');
  own.put('notes/new.md', 'The goose sleeps in the chapel.\n');
  fs.renameSync(path.join(own.home, 'notes/n4.md'), path.join(own.home, 'n4.md'));
  const some = await sent(() => own.arra(['again']));
  expect(some.texts.length).toBeLessThanOrEqual(CHECK + 2);
  for (const word of ['lighthouse', 'chapel']) expect(some.texts.filter((text) => text.includes(word))).toHaveLength(1);
  const asked = async () => Promise.all(['who sleeps in the chapel', 'number3', 'eggs near pond2 and barn4'].map(async (q) => (await own.arra([q])).out));
  const [kept, answers] = [await vectors(own), await asked()];
  const all = await sent(() => own.arra(['again', '--all']));
  expect(all.texts.length).toBeGreaterThanOrEqual(NOTES);
  expect(all.out).not.toContain(ONCE);
  expect([await vectors(own), await asked()]).toEqual([kept, answers]);
}, 60_000);

const REASONS: Array<[why: string, spoil: (own: OwnArra) => void | Promise<void>, once: boolean]> = [
  ['nobody wrote down how they were made', (own) => change(own, "DELETE FROM settings WHERE key = 'own_vectors_made'"), true],
  ['they were made in another way', (own) => change(own, "UPDATE settings SET value = 'another' WHERE key = 'own_vectors_made'"), false],
  ['the model answers otherwise now, under its old name', async (own) => {
    const lance = await import('@lancedb/lancedb'), db = await lance.connect(path.join(dataDir(own), 'lancedb')), table = await db.openTable((await db.tableNames())[0]!);
    await table.update({ values: { vector: Array.from({ length: 768 }, (_, n) => (n === 5 ? 1 : 0)) } });
    db.close();
  }, false],
  ['the old vectors are not there', (own) => fs.renameSync(path.join(dataDir(own), 'lancedb'), path.join(own.home, 'away')), false],
];
test.each(REASONS)('all are asked for when %s', async (_, spoil, once) => {
  const own = await filled('keeps-none');
  await spoil(own);
  const { out, texts } = await sent(() => own.arra(['again']));
  expect(texts.length).toBeGreaterThanOrEqual(NOTES);
  expect(out.includes(ONCE)).toBe(once);
  const next = await sent(() => own.arra(['again']));
  expect([next.texts.length <= CHECK, next.out.includes(ONCE)]).toEqual([true, false]);
}, 60_000);

test('one damaged vector is asked for, the others stay', async () => {
  const own = await filled('keeps-one'), lance = await import('@lancedb/lancedb'), db = await lance.connect(path.join(dataDir(own), 'lancedb'));
  const table = await db.openTable((await db.tableNames())[0]!);
  await table.update({ where: "text LIKE '%number30 %'", values: { vector: Array(768).fill(0) } });
  db.close();
  const { texts } = await sent(() => own.arra(['again']));
  expect(texts.length).toBeLessThanOrEqual(CHECK + 1);
  expect(texts.some((text) => text.includes('number30 '))).toBe(true);
  expect((await vectors(own)).every(([, one]) => one.some((n) => n !== 0))).toBe(true);
}, 60_000);

test('the embedder goes away: those of before stay in use, and nothing vouches for them that did not before', async () => {
  const own = await filled('keeps-down', 150), mark = () => look<{ value: string }>(own, "SELECT value FROM settings WHERE key = 'own_vectors_made'")[0]?.value ?? '';
  change(own, "DELETE FROM settings WHERE key = 'own_vectors_made'");
  own.put('notes/n9.md', 'Zeppelin.\n');
  const kill = own.put('gone.ts', `const real = fetch; let n = 0; globalThis.fetch = Object.assign((...a) => String(a[0]).includes('/embed') && n++ ? Promise.resolve(new Response('gone', { status: 500 })) : real(...a), real);`);
  const { out } = await own.arra(['again'], { preload: kill });
  expect(out).toContain('what I know of the meaning of your notes is from before');
  expect(mark()).toBe('');
  expect((await own.arra(['number12'])).out).toContain('Duck number12');
}, 60_000);
