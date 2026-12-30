// An invite is for one person, once: the second use of a code is refused, and the person who used it holds a token named as they typed.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberInvites } from '@/db/index.ts';
import { LOOPBACK, asMaster, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const invite = async (body: object = {}) => (await call(connect(), 'POST', '/api/connect/invites', { headers: asMaster(), body })).body;

test('an admin makes a link; one person uses it; nobody can use it again', async () => {
  const made = await invite();
  expect(made.url).toBe(`/connect?invite=${made.code}`);
  expect(made).toMatchObject({ scope: 'read', tenant: 'default' });
  const first = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name: 'Zed Guest' } });
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ scope: 'read', tenant: 'default', mcpPath: '/mcp' });
  expect(first.body.login).toMatch(/^invite:zed-guest-/);
  const row = db.select().from(memberInvites).get()!;
  expect(row.usedAt).not.toBeNull();
  expect(row.usedBy).toBe('Zed Guest');
  const again = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name: 'Someone Else' } });
  expect(again.status).toBe(401);
  expect(again.body.error).toContain('used already');
});

test('the code is not stored: only its hash', async () => {
  const made = await invite();
  expect(JSON.stringify(db.select().from(memberInvites).all())).not.toContain(made.code);
});

test('a name is needed before the invite is spent', async () => {
  const made = await invite();
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code } })).status).toBe(400);
  expect((await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name: 'Zed' } })).status).toBe(200);
});

test('an invite can grant write, and the minted token has it', async () => {
  const made = await invite({ scope: 'write' });
  const minted = await call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: made.code, name: 'Wen' } });
  expect(minted.body.scope).toBe('write');
});
