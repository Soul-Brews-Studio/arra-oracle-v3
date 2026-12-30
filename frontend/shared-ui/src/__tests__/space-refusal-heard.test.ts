/** The server refuses the space this browser chose, from the first read on: Studio hears it from the page's own request, and before the page does. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';

const FIRST = { space: 'cedar', reason: 'no-token' as const, words: 'tenant token required', late: false };

test('it is known when the page gets its answer, and the page gets the answer whole', async () => {
  space.setTenant('cedar');
  expect(spaceRefusal()).toBeNull();
  server.answer = refuse('tenant token required');
  const seen = await ask('/api/v1/health').then(async (answer) => [spaceRefusal(), answer.status, await answer.json()]);
  expect(seen).toEqual([FIRST, 400, { success: false, error: 'tenant token required' }]);
});

test('the first one stays until the page is loaded again', async () => {
  server.answer = refuse('invalid tenant token');
  expect((await ask('/api/v1/stats')).status).toBe(400);
  server.answer = () => Response.json({ success: true });
  await ask('/api/v1/stats');
  expect(spaceRefusal()).toEqual(FIRST);
});
