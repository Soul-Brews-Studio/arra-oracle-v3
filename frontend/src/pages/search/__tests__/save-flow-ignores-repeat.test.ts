// runSave: a second save while one is in flight, or after one is saved, does nothing (one click, one trace).
import { expect, test } from 'bun:test';
import { runSave } from '../saveTraceFlow';
import { holder } from './kit';

test('a double click while saving calls the saver once', async () => {
  const h = holder();
  let calls = 0;
  let finish: (id: string) => void = () => {};
  const saver = () => { calls++; return new Promise<string>((resolve) => { finish = resolve; }); };
  const first = runSave(h.get, h.set, saver);
  await runSave(h.get, h.set, saver);
  finish('tr-1');
  await first;
  expect(calls).toBe(1);
  expect(h.get()).toEqual({ status: 'saved', traceId: 'tr-1' });
});

test('after saved, another save does nothing', async () => {
  const h = holder({ status: 'saved', traceId: 'tr-1' });
  let calls = 0;
  await runSave(h.get, h.set, async () => { calls++; return 'tr-2'; });
  expect(calls).toBe(0);
  expect(h.seen).toEqual([]);
});
