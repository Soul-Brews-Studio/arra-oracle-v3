// The page's client speaks to /api/connect/*: mint posts the invite and name, revoke and scope post to the member's id, a refusal says why.
import { afterEach, expect, test } from 'bun:test';
import { connectClient } from '../../../api/connect';
import { fakeServer } from './kit';

let server: ReturnType<typeof fakeServer>;
afterEach(() => server.restore());

test('mint posts to /api/connect/token with the invite and the typed name', async () => {
  server = fakeServer({ token: 'arra_m_x', id: 'mt_1', login: 'l', tenant: 'default', mcpPath: '/mcp', scope: 'read' });
  const minted = await connectClient.mint({ invite: 'arra_i_c', name: 'Zed' });
  expect(minted.token).toBe('arra_m_x');
  expect(server.asked).toEqual([{ method: 'POST', path: '/api/connect/token', body: { invite: 'arra_i_c', name: 'Zed' } }]);
});

test('revoke posts to the member\'s revoke route', async () => {
  server = fakeServer({ revoked: true });
  await connectClient.revoke('mt_bob');
  expect(server.asked).toEqual([{ method: 'POST', path: '/api/connect/members/mt_bob/revoke', body: {} }]);
});

test('the scope switch posts the new scope', async () => {
  server = fakeServer({ id: 'mt_bob', scope: 'write' });
  await connectClient.setScope('mt_bob', 'write');
  expect(server.asked).toEqual([{ method: 'POST', path: '/api/connect/members/mt_bob/scope', body: { scope: 'write' } }]);
});

test('members and me are GETs; the list is unwrapped', async () => {
  server = fakeServer({ members: [{ id: 'a' }] });
  expect(await connectClient.members()).toEqual([{ id: 'a' } as never]);
  expect(server.asked[0]).toEqual({ method: 'GET', path: '/api/connect/members', body: undefined });
});

test('a refusal carries the server\'s words', async () => {
  server = fakeServer({ error: 'Admins only.' }, 403);
  await expect(connectClient.members()).rejects.toThrow('Admins only.');
});
