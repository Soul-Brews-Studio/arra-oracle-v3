/** The space was open, and then it is refused: the server has a new token, or another tab took this browser's away. The pages are drawn by then, so it is said to be late. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';

const good = () => Response.json({ success: true });

test('late from the first good answer on; the last refusal counts, and a good answer ends it', async () => {
  space.setTenant('cedar');
  server.answer = good;
  await ask('/api/v1/health'); // of a named space, which the server would refuse
  server.answer = refuse('tenant token required');
  await ask('/api/v1/menu/layout');
  expect(spaceRefusal()).toEqual({ space: 'cedar', reason: 'no-token', words: 'tenant token required', late: true });
  space.setTenant('maple');
  server.answer = refuse('invalid tenant token');
  await ask('/api/v1/list');
  expect(spaceRefusal()).toEqual({ space: 'maple', reason: 'wrong-token', words: 'invalid tenant token', late: true });
  server.answer = good;
  await ask('/api/v1/list');
  expect(spaceRefusal()).toBeNull();
});
