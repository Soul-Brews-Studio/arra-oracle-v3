// Unblock posts to the member's unblock route; an admin's Unblock action reloads the list after it.
import { afterEach, expect, test } from 'bun:test';
import { connectClient } from '../../../api/connect';
import { connectActions, initialConnectState, type ConnectState } from '../connect-actions';
import { fakeServer, me } from './kit';

let server: ReturnType<typeof fakeServer> | null = null;
afterEach(() => server?.restore());

test('unblock posts to /api/connect/members/:id/unblock', async () => {
  server = fakeServer({ unblocked: true });
  await connectClient.unblock('mt_ann');
  expect(server.asked).toEqual([{ method: 'POST', path: '/api/connect/members/mt_ann/unblock', body: {} }]);
});

test('the unblock action calls the client, then reloads me and members', async () => {
  const calls: string[] = [];
  let state: ConnectState = { ...initialConnectState };
  const client = { ...connectClient, me: async () => { calls.push('me'); return me({ isAdmin: true }); }, members: async () => { calls.push('members'); return []; }, unblock: async (id: string) => { calls.push(`unblock ${id}`); } };
  await connectActions(client, '', () => state, (change) => { state = { ...state, ...change }; }).unblock('mt_ann');
  expect(calls).toEqual(['unblock mt_ann', 'me', 'members']);
  expect(state.busy).toBe(false);
});
