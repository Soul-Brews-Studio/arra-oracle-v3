// The note is stored before the embedder is asked. So an embedder that is slow, or never answers, must not make it look lost: `arra learn` gave up after 5 s
// with an error, and whoever told the note again had it twice.
import { embedder, startVectors, stored, tell, withLearnRoutes } from './_told-kit.ts';
import { expect, test } from 'bun:test';

withLearnRoutes();

test('the answer does not wait for a slow embedder, and the vector comes after it', async () => {
  await startVectors();
  let answer = () => {};
  embedder.before = () => new Promise<void>((done) => { answer = done; });
  const started = performance.now(), told = await tell('The dentist moved to Friday, half past three.');
  expect(told).toMatchObject({ status: 200, embedding: 'pending' });
  expect(performance.now() - started).toBeLessThan(4500); // `arra learn` waits 5 s
  expect(await stored()).toEqual([]);
  answer();
  for (let i = 0; i < 100 && !(await stored()).length; i++) await Bun.sleep(20);
  expect(await stored()).toEqual([told.id]);
}, 15_000);
