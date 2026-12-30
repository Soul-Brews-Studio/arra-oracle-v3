/** Answers come back in any order. What an older request brings, good or refused, does not take away what a newer one said. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';

const good = () => Response.json({ success: true });
/** Sends a request whose answer waits; `bring` hands it over. */
function slow(url: string) {
  let bring!: (answer: Response) => void;
  server.answer = () => new Promise<Response>((done) => { bring = done; });
  const asked = ask(url);
  return async (answer: Response) => { bring(answer); await asked; };
}

test('an old good answer does not take the refusal away, and an old refusal does not bring it back', async () => {
  space.setTenant('cedar');
  server.answer = good;
  await ask('/api/v1/list');
  const oldGood = slow('/api/v1/settings');
  server.answer = refuse('tenant token required');
  await ask('/api/v1/list');
  await oldGood(good());
  expect(spaceRefusal()).toMatchObject({ space: 'cedar', late: true });

  const oldRefusal = slow('/api/v1/settings');
  server.answer = good;
  await ask('/api/v1/list');
  expect(spaceRefusal()).toBeNull();
  await oldRefusal(refuse('tenant token required')());
  expect(spaceRefusal()).toBeNull();
});
