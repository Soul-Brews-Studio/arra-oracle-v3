// The page's glue (what Connect.tsx wires to the buttons), against a fake client: load, mint with and without an invite, revoke, scope, invite, and a failure said on the page.
import { expect, test } from 'bun:test';
import type { ConnectClient } from '../../../api/connect';
import { connectActions, initialConnectState, type ConnectState } from '../connect-actions';
import { me, member } from './kit';

const MINTED = { token: 'arra_m_secret', id: 'mt_1', login: 'ann@acme.test', tenant: 'default', mcpPath: '/mcp', scope: 'read' as const };

function rig(over: Partial<ConnectClient> = {}, inviteCode = '', first = me()) {
  let state: ConnectState = { ...initialConnectState };
  const calls: string[] = [];
  let current = first;
  const client: ConnectClient = {
    me: async () => { calls.push('me'); return current; },
    members: async () => { calls.push('members'); return [member('mt_bob', 'bob@acme.test')]; },
    mint: async (input) => { calls.push(`mint ${JSON.stringify(input)}`); return MINTED; },
    revoke: async (id) => { calls.push(`revoke ${id}`); },
    unblock: async (id) => { calls.push(`unblock ${id}`); },
    setScope: async (id, scope) => { calls.push(`scope ${id} ${scope}`); },
    createInvite: async () => { calls.push('invite'); return { code: 'arra_i_c', url: '/connect?invite=arra_i_c', scope: 'read', tenant: 'default', expiresAt: 1 }; },
    ...over,
  };
  const actions = connectActions(client, inviteCode, () => state, (change) => { state = { ...state, ...change }; });
  return { actions, calls, get: () => state, setMe: (next: typeof first) => { current = next; } };
}

test('start loads who I am; an admin also loads the members; a failure is the error status', async () => {
  const person = rig();
  await person.actions.start();
  expect(person.get().status).toBe('ready');
  expect(person.get().members).toEqual([]);
  expect(person.calls).toEqual(['me']);
  const admin = rig({}, '', me({ isAdmin: true }));
  await admin.actions.start();
  expect(admin.get().members.map((m) => m.id)).toEqual(['mt_bob']);
  const down = rig({ me: async () => { throw new Error('down'); } });
  await down.actions.start();
  expect(down.get().status).toBe('error');
});

test('mint keeps the token for the page and reloads; with an invite link it sends the code and the trimmed name', async () => {
  const plain = rig();
  await plain.actions.mint();
  expect(plain.get().minted?.token).toBe('arra_m_secret');
  expect(plain.calls).toEqual(['mint {}', 'me']);
  expect(plain.get().busy).toBe(false);
  const guest = rig({}, 'arra_i_x');
  guest.actions.setName('  Zed ');
  await guest.actions.mint();
  expect(guest.calls[0]).toBe('mint {"invite":"arra_i_x","name":"Zed"}');
});

test('revoking the token just minted hides it; revoking another keeps it; scope and invite call the server', async () => {
  const r = rig({}, '', me({ isAdmin: true }));
  await r.actions.mint();
  await r.actions.revoke('mt_bob');
  expect(r.get().minted?.id).toBe('mt_1');
  await r.actions.revoke('mt_1');
  expect(r.get().minted).toBeNull();
  await r.actions.setScope('mt_bob', 'write');
  await r.actions.createInvite();
  expect(r.calls).toContain('revoke mt_bob');
  expect(r.calls).toContain('scope mt_bob write');
  expect(r.get().invite?.code).toBe('arra_i_c');
});

test('a refusal is said on the page, the button comes back, and a new action clears the old words', async () => {
  const r = rig({ revoke: async () => { throw new Error('Admins only.'); } });
  await r.actions.revoke('mt_bob');
  expect(r.get().error).toBe('Admins only.');
  expect(r.get().busy).toBe(false);
  await r.actions.createInvite();
  expect(r.get().error).toBe('');
});
