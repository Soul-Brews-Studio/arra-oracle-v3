/** What says nothing of the space this browser chose is not taken for a refusal of it: that would take every page away. */
import { expect, test } from 'bun:test';
import { ask, refuse, server, space, spaceRefusal } from './refusal-env';

const required = refuse('tenant token required');
const ANSWERS: Array<[string, string, () => Response, RequestInit?]> = [
  ['the list of organisations goes out without the chosen space', '/api/v1/tenants', required],
  ['and so does the list of this arra\'s own', '/api/v1/arra/spaces', required],
  ['a page that names a space of its own', '/api/v1/stats', required, { headers: { 'X-Oracle-Tenant': 'maple' } }],
  ['a form with a name that is none', '/api/v1/connect/invites', refuse('invalid tenant id'), { method: 'POST' }],
  ['a plugin\'s path that hands on what another server said', '/api/v1/made-up/list', required],
  ['a write: the next read says it too', '/api/v1/settings', required, { method: 'POST' }],
  ['another server', 'http://b.example:47778/api/v1/stats', required],
  ['another server, which a gateway stands in for here', '/api/v1/search', () => Response.json({ success: false, error: 'tenant token required' }, { status: 400, headers: { 'X-Gateway-Service': 'http://b.example:47778' } })],
  ['not the API', '/files/x', required],
  ['a 400 about the request', '/api/v1/list', refuse('limit must be a number')],
  ['a 400 that only holds the words', '/api/v1/list', refuse('no tenant token required here')],
  ['the words with another status', '/api/v1/list', refuse('tenant token required', 403)],
  ['a 400 that is no JSON', '/api/v1/list', () => new Response('<h1>Bad Request</h1>', { status: 400 })],
  ['a 400 with nothing in it', '/api/v1/list', () => Response.json(null, { status: 400 })],
];

for (const [what, url, answer, init] of ANSWERS) {
  test(what, async () => {
    space.setTenant('cedar');
    server.answer = answer;
    const { status } = answer();
    expect([(await ask(url, init)).status, spaceRefusal()]).toEqual([status, null]);
  });
}

test('the same page does hear the one that counts', async () => {
  server.answer = refuse('invalid tenant token');
  await ask('/api/v1/list');
  expect(spaceRefusal()).toEqual({ space: 'cedar', reason: 'wrong-token', words: 'invalid tenant token', late: false });
});
