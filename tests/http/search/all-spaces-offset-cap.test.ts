// #3313 review: all-spaces search pulls offset + a page from every tenant into memory, and offset had no bound. An
// offset above 10,000 is refused (400) for an all-spaces search; a single-tenant search is unchanged.
import { expect, test } from 'bun:test';
import { ask, EVERYTHING, TERM } from '@tests/_support/all-spaces-kit.ts';

test('all-spaces search refuses an offset above 10,000 and still serves 10,000', async () => {
  expect((await ask(`/api/search?q=${TERM}&mode=fts&offset=10001`, EVERYTHING)).status).toBe(400);
  expect((await ask(`/api/search?q=${TERM}&mode=fts&offset=10000`, EVERYTHING)).status).toBe(200);
  expect((await ask(`/api/search?q=${TERM}&mode=fts&offset=10001`)).status).toBe(200);
});
