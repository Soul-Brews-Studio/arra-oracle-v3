// A run without the settings, before the space has a folder, lists no removal. A job that was embedding the note still
// stores no vector for it (#3436).
import { afterAll, expect, test } from 'bun:test';
import { ask, embedAnswer, ENV, local, stored, todo } from '@tests/_support/private-live-kit.ts';
import { reindex, remove } from '@tests/_support/private-live-notes.ts';

afterAll(local.stop);

test('a note removed that way while it is embedded leaves no vector and no line on the list', async () => {
  let once = true;
  local.answer = async (input, request) => {
    if (once) {
      once = false;
      delete process.env.ORACLE_PRIVATE_VECTOR_SPACES;
      await remove('cedar', ['unlisted']);
      process.env.ORACLE_PRIVATE_VECTOR_SPACES = ENV.ORACLE_PRIVATE_VECTOR_SPACES;
    }
    return embedAnswer(input, request);
  };
  await reindex('cedar', { unlisted: 'made-up gorse', kept: 'made-up fern' });
  await ask('cedar', 'GET', '/api/tiers');
  expect((await stored('cedar')).map((row) => row.id)).toEqual(['kept']);
  expect(todo()).toEqual([]);
});
