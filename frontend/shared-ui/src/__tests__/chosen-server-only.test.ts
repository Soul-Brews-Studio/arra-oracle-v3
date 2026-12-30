/** The page comes from one server, and the person chose another. Where the page stands and a refusal are about the chosen one: the page's own server hears no name of a space from there, and what it says is not said of the chosen one. */
import { expect, test } from 'bun:test';

const PAGE = 'http://localhost:47778', CHOSEN = 'http://chosen.example:47778';
(globalThis as Record<string, unknown>).refusalKept = [['arra-server', CHOSEN]];
const { ask, kept, refuse, sent, server, space, spaceRefusal } = await import('./refusal-env');
const { activeOrigin, homeOrigin } = await import('../host');

test('each server gets what was chosen for it', async () => {
  expect([activeOrigin, homeOrigin]).toEqual([CHOSEN, PAGE]);
  space.setTenant('cedar');
  kept.set(`arra-tenant@${CHOSEN}`, 'maple'); // another tab
  await ask('/api/v1/learn', { method: 'POST', body: '{}' });
  await ask(`${CHOSEN}/api/v1/learn`, { method: 'POST', body: '{}' });
  kept.set(`arra-tenant@${PAGE}`, 'willow');
  await ask('/api/v1/list');
  expect(sent.map(({ tenant }) => tenant)).toEqual([null, 'cedar', 'willow']);
  server.answer = refuse('tenant token required');
  await ask('/api/v1/list');
  expect(spaceRefusal()).toBeNull();
  await ask(`${CHOSEN}/api/v1/list`);
  expect(spaceRefusal()).toMatchObject({ space: 'cedar', reason: 'no-token' });
});
