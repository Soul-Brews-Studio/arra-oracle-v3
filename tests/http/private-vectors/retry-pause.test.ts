// A failed try is not made again by the next call: there is a pause, and it grows (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, embedAnswer, learn, local, todo } from '@tests/_support/private-live-kit.ts';
import { retryPause } from '@/vector/private-catch-up.ts';
import { consoleOf } from '@tests/_support/private-store-kit.ts';

let now = 1_000_000;
retryPause.now = () => now;
afterAll(local.stop);
const down = () => new Response('no', { status: 500 });
/** A call `ms` later; how many tries it made. */
async function after(ms: number): Promise<number> {
  now += ms;
  const before = local.asked.length;
  await ask('relic', 'GET', '/api/tiers');
  return local.asked.length - before;
}

test('calls during the pause make no try and print nothing; each failure doubles it, up to a limit', async () => {
  local.answer = down;
  await learn('relic', 'A made-up note about amber');
  const { firstMs, maxMs } = retryPause;
  expect(await consoleOf(async () => { for (let i = 0; i < 5; i++) expect(await after(0)).toBe(0); })).toBe('');
  expect([await after(firstMs - 1), await after(1)]).toEqual([0, 1]);
  expect([await after(2 * firstMs - 1), await after(1)]).toEqual([0, 1]);
  expect([await after(4 * firstMs - 1), await after(1)]).toEqual([0, 1]);
  for (let i = 0; i < 10; i++) await after(maxMs);
  expect([await after(maxMs - 1), await after(1)]).toEqual([0, 1]);
});

test('a try that succeeds ends the pause: the next failure starts from the first again', async () => {
  local.answer = embedAnswer;
  expect(await after(retryPause.maxMs)).toBe(1);
  expect(todo()).toEqual([]);
  local.answer = down;
  await learn('relic', 'A made-up note about fern');
  expect([await after(retryPause.firstMs - 1), await after(1)]).toEqual([0, 1]);
});
