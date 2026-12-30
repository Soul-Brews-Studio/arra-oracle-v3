/** #3466: the two reads of one search share one question to the vector store; the smaller one gets the front of its answer. */
import { expect, test } from 'bun:test';
import { nearest, shareNearest } from '@/search/nearest.ts';

function store(size = 1000) {
  const asked: number[] = [];
  const ask = async (k: number) => { asked.push(k); const ids = Array.from({ length: Math.min(k, size) }, (_, i) => `n${i}`); return { ids, distances: ids.map((_, i) => i), documents: ids, metadatas: ids.map((id) => ({ id })) }; };
  return { asked, ask };
}

test('outside a shared search every call goes to the store as it is', async () => {
  const { asked, ask } = store();
  await nearest(ask, 'q', 40, 1, ask); await nearest(ask, 'q', 200, 1, ask);
  expect(asked).toEqual([40, 200]);
});

test('the store is asked once for the widest, and each read gets exactly what it asked for', async () => {
  const { asked, ask } = store();
  await shareNearest(200, async () => {
    expect(await nearest(ask, 'q', 40, 1, ask)).toEqual(await store().ask(40));
    expect(await nearest(ask, 'q', 200, 1, ask)).toEqual(await store().ask(200));
  });
  expect(asked).toEqual([200]);
});

test('a filtered read asks three times as wide, another question or store asks for itself, a wider round asks again', async () => {
  const [one, two] = [store(), store()];
  await shareNearest(200, async () => {
    await nearest(one.ask, 'q', 120, 3, one.ask); await nearest(one.ask, 'q', 600, 3, one.ask);
    await nearest(one.ask, 'other', 10, 1, one.ask); await nearest(two.ask, 'q', 10, 1, two.ask); await nearest(one.ask, 'q', 2000, 3, one.ask);
  });
  expect(one.asked).toEqual([600, 200, 2000]);
  expect(two.asked).toEqual([200]);
});

test('a store with fewer hits than asked still looks exhausted, and a failure is not asked again', async () => {
  const { ask } = store(30); let calls = 0;
  const down = async (): Promise<{ ids: string[] }> => { calls++; throw new Error('down'); };
  await shareNearest(200, async () => {
    expect((await nearest(ask, 'q', 40, 1, ask)).ids).toHaveLength(30);
    for (const k of [40, 200]) expect(nearest(down, 'q', k, 1, down)).rejects.toThrow('down');
  });
  expect(calls).toBe(1);
});
