/** A press on the space the page stands in does nothing. After a refusal it loads the page again: the notice stands until then. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from '../../../__tests__/refusal-env';

const { DEFAULT_SPACE_ID, pickSpace } = await import('..');
let reloads = 0;
(globalThis as Record<string, any>).window.location.reload = () => { reloads += 1; };

test('the way back loads the page, also to the space it stands in', async () => {
  pickSpace(DEFAULT_SPACE_ID);
  expect(reloads).toBe(0); // nothing to do: it is here already
  server.answer = refuse('tenant token required');
  await ask('/api/v1/list'); // the default space asks for a token itself
  expect(spaceRefusal()?.space).toBe('');
  pickSpace(DEFAULT_SPACE_ID);
  expect([reloads, space.getTenant()]).toEqual([1, '']);
});
