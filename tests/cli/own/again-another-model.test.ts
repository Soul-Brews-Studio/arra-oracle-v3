/** A note is found by its meaning only when the settings name the model that made its vector: so it is after `again` and after `again --back`, too. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { madeUpEmbedder } from '@tests/_support/made-up-embedder.ts';
import { ownArra } from '@tests/_support/own-arra-kit.ts';
import { dataDir, goBack, look } from '@tests/_support/own-index.ts';

const [GEMMA, BGE] = ['embeddinggemma', 'bge-m3'], embedder = madeUpEmbedder(`${GEMMA}:made-up`), moved = madeUpEmbedder(`${GEMMA}:made-up`);
const here = ownArra('another-model', { embedder: embedder.url }), settings = (dir = dataDir(here)) => path.join(dir, 'vector-server.json');
/** The model that the settings of an index name, and those that its vectors are of. */
function models(dir = dataDir(here)): string[] {
  const { collections } = JSON.parse(fs.readFileSync(settings(dir), 'utf8')) as { collections: object };
  const made = look<{ key: string }>(here, 'SELECT DISTINCT model_key AS key FROM vector_index_manifest', path.join(dir, 'oracle.db')).map((row) => row.key);
  return [...Object.keys(collections), ...made].map((key) => key.replace('-made-up', ''));
}
const before = () => fs.readdirSync(path.join(dataDir(here), 'before')).map((name) => path.join(dataDir(here), 'before', name));
const byMeaning = async () => (await here.arra(['what', 'is', 'mum', 'allergic', 'to'])).out;

beforeAll(async () => {
  here.put('notes/crab.md', 'แม่แพ้กุ้งกับปู\n');
  await here.arra(['notes']);
});
afterAll(() => { embedder.stop(); moved.stop(); });

test('again: the model of then was taken away and another one came', async () => {
  embedder.models = [`${BGE}:made-up`];
  expect((await here.arra(['again'])).code).toBe(0);
  expect(models()).toEqual([BGE, BGE]);
  expect(before().map(models)).toEqual([[GEMMA, GEMMA]]);
  expect(await byMeaning()).not.toContain('by words only');
});

test('again --back: its model comes back with it, and goes with it when that is undone', async () => {
  embedder.models = [`${GEMMA}:made-up`, `${BGE}:made-up`];
  expect((await goBack(here)).code).toBe(0);
  expect(models()).toEqual([GEMMA, GEMMA]);
  expect(await byMeaning()).toContain('แม่แพ้กุ้งกับปู');
  expect((await goBack(here)).code).toBe(0);
  expect(models()).toEqual([BGE, BGE]);
  expect((await goBack(here)).code).toBe(0);
});

for (const [line, has] of [[['again', '--back'], [GEMMA, BGE]], [['again'], [BGE]]] as const) {
  test(`${line.join(' ')}, killed before the settings change places: by the next arra each note is found by its meaning again`, async () => {
    embedder.models = has.map((model) => `${model}:made-up`);
    expect((await here.arra([...line], { preload: path.resolve(import.meta.dir, '../../_support/kill-at.ts'), env: { KILL_AT: 'settings' } })).code).toBe(137);
    expect(models()).toEqual([GEMMA, BGE]);
    embedder.models = [`${GEMMA}:made-up`, `${BGE}:made-up`];
    expect((await here.arra([])).out).toContain('by meaning (embeddinggemma');
    expect(await byMeaning()).toContain('แม่แพ้กุ้งกับปู');
  });
}

test('the same model answers at another address now: that is not forgotten by going back', async () => {
  await here.arra(['again']);
  fs.writeFileSync(settings(), fs.readFileSync(settings(), 'utf8').replaceAll(embedder.url, moved.url));
  embedder.down = true;
  expect((await goBack(here)).code).toBe(0);
  expect(await byMeaning()).toContain('แม่แพ้กุ้งกับปู');
});
