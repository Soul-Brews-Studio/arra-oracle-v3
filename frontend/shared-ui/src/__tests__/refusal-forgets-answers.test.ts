/** What this browser keeps to draw pages faster was read with the token. When the server refuses the space, a note must not be drawn from there any more. */
import { expect, spyOn, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';
import { cached, idbStore } from '../cache';

let reads = 0;
const note = () => cached('made-up::cedar::doc', 60_000, async () => { reads += 1; return 'a made-up private line'; });

test('kept while the space is open, gone with the refusal', async () => {
  space.setTenant('cedar');
  await note();
  await ask('/api/v1/list');
  await note();
  expect(reads).toBe(1);
  const big = spyOn(idbStore, 'clear'); // the long ones
  server.answer = refuse('invalid tenant token');
  await ask('/api/v1/list');
  expect([spaceRefusal()?.late, big.mock.calls.length]).toEqual([true, 1]);
  await note();
  expect(reads).toBe(2); // asked of the server again, which refuses it
});
