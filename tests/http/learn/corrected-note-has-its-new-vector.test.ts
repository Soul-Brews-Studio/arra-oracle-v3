// A note corrected with PUT /api/learn/:id is found by the meaning of its new words. Until the next index run, search by meaning gave the old ones.
import { correct, embedder, nextRun, startVectors, stored, storedWords, tell, withLearnRoutes } from './_told-kit.ts';
import { expect, test } from 'bun:test';

withLearnRoutes();
const OLD = 'The spare key is under the green pot.', NEW = 'Somchai next door keeps the spare key.';

test('the old words go and the new ones come', async () => {
  await startVectors();
  const other = await tell('Aunt Nok lives in Rayong now.');
  await nextRun({ run: true });
  const told = await tell(OLD);
  expect((await storedWords()).join()).toContain(OLD);
  expect(await correct(told.id, NEW)).toBe(200);
  expect((await stored()).sort()).toEqual([other.id, told.id].sort());
  const words = (await storedWords()).join();
  expect(words).toContain(NEW);
  expect(words).not.toContain(OLD);
  expect(await nextRun()).toEqual({ embeds: [], takesAway: [] });
});

test('when no embedder answers, the old words are gone all the same, and the next index run embeds the new ones', async () => {
  const told = await tell(OLD);
  embedder.down = true;
  expect(await correct(told.id, NEW)).toBe(200);
  expect(await stored()).not.toContain(told.id);
  expect((await nextRun()).embeds).toEqual([told.id]);
}, 20_000);
