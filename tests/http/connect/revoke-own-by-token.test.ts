// A person who joined by invite has no Tailscale login; holding the token is the proof that it is theirs to revoke. Only their own.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberTokens } from '@/db/index.ts';
import { asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const LOOP = { 'x-arra-peer-ip': '127.0.0.1' };
const revoked = (id: string) => db.select().from(memberTokens).all().find((row) => row.id === id)?.revokedAt !== null;

async function joinByInvite(name: string) {
  const { body: invite } = await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster() });
  return (await call(connect(), 'POST', '/api/connect/token', { headers: LOOP, body: { invite: invite.code, name } })).body;
}

test('an invite member revokes their own token with the token itself', async () => {
  const zed = await joinByInvite('Zed');
  const { status } = await call(connect(), 'POST', `/api/connect/members/${zed.id}/revoke`, { headers: { authorization: `Bearer ${zed.token}` } });
  expect(status).toBe(200);
  expect(revoked(zed.id)).toBe(true);
});

test('a member token cannot revoke someone else\'s token', async () => {
  const zed = await joinByInvite('Zed');
  const ann = (await call(connect(), 'POST', '/api/connect/token', { headers: { ...LOOP, 'tailscale-user-login': 'ann@acme.test' } })).body;
  const { status } = await call(connect(), 'POST', `/api/connect/members/${ann.id}/revoke`, { headers: { authorization: `Bearer ${zed.token}` } });
  expect(status).toBe(403);
  expect(revoked(ann.id)).toBe(false);
  expect(await mintFor('bob@acme.test')).toStartWith('arra_m_');
});
