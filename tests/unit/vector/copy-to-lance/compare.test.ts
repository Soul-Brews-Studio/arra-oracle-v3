// #3458: the compare command holds old and new to the tolerance of docs/VECTOR-COPY.md.
import '@tests/_support/own-data-dir.ts';
import { expect, test } from 'bun:test';
import { outside, runCompare, TOLERANCE } from '@/vector/copy/compare.ts';
import { COMPARE_QUESTIONS } from '@/vector/copy/questions.ts';
import { note, world } from '@tests/_support/copy-lance-kit.ts';
import { embedder } from '@tests/_support/two-engines-kit.ts';

const hits = (...pairs: Array<[string, number]>) => pairs.map(([id, distance]) => ({ id, distance }));

test('the numbers are the ones written in the docs', async () => {
  expect(TOLERANCE).toEqual({ unit: 1e-4, distance: 1e-5, tie: 1e-6, top: 10 });
  const doc = await Bun.file('docs/VECTOR-COPY.md').text();
  for (const number of ['1e-4', '1e-5', '1e-6', 'top 10']) expect(doc).toContain(number);
  expect(COMPARE_QUESTIONS.length).toBe(20);
});

test('same ids in the same order; a swap only within a tie; distances close', () => {
  const old = hits(['a', 0.1], ['b', 0.2], ['c', 0.2000005], ['d', 0.3]);
  expect(outside(old, old)).toEqual([]);
  expect(outside(old, hits(['a', 0.1], ['c', 0.2], ['b', 0.2000005], ['d', 0.3]))).toEqual([]);
  expect(outside(old, hits(['b', 0.1], ['a', 0.2], ['c', 0.2], ['d', 0.3]))).toEqual([0, 1]);
  expect(outside(old, hits(['a', 0.1001], ['b', 0.2], ['c', 0.2], ['d', 0.3]))).toEqual([0]);
  expect(outside(old, hits(['a', 0.1], ['b', 0.2], ['c', 0.2], ['z', 0.3]))).toEqual([3]);
  expect(outside(old, hits(['a', 0.1]))).toEqual([-1]);
});

test('a copy answers as the old store does, private rows aside; a changed or missing row is found', async () => {
  const w = world();
  w.addNotes('relic', 'n3', 'n9');
  await w.add('main', Array.from({ length: 300 }, (_, i) => note(`n${i}`, undefined, `made-up w${i}`)));
  await w.copy();
  const run = () => runCompare({ from: w.from, db: w.db, to: w.to, privateSpaces: ['relic'], embedderFor: () => embedder });
  const same = await run();
  expect(same).toEqual({ ok: true, collections: [{ collection: 'main', questions: 20, failed: [], notUnit: 0 }] });
  await w.add('main', [note('n5', undefined, 'how do we restart the server safely')]); // the old store moved on
  expect((await run()).ok).toBe(false);
  await w.add('main', [note('extra')]);
  await expect(run()).rejects.toThrow('run copy-to-lance first');
});
