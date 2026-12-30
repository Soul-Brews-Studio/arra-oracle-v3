/** Studio on another address than its server, in the open default space: the picker asks for the numbers of each space by name, and one that is refused is not the chosen one. */
import { expect, test } from 'bun:test';

(globalThis as Record<string, unknown>).refusalPage = 'https://studio.buildwithoracle.com'; // a public page of ours: its server is the one on this computer (host.ts)
const { ask, refuse, sent, server, spaceRefusal } = await import('./refusal-env');
const STATS = 'http://localhost:47778/api/v1/stats';

test('a request that names a space itself says nothing of the chosen one; one that names none does', async () => {
  server.answer = refuse('tenant token required');
  expect((await ask(STATS, { headers: { 'X-Oracle-Tenant': 'cedar' } })).status).toBe(400);
  expect([sent, spaceRefusal()]).toEqual([[{ tenant: 'cedar', token: null }], null]);
  await ask(STATS);
  expect(spaceRefusal()).toMatchObject({ space: '', reason: 'no-token' });
});
