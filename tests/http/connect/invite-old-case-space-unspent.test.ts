// An unused invite an earlier build made under another case of a space id (`Gold`) is refused and stays unspent (#3388):
// its token would be stored under the old spelling, which /mcp refuses. The person is told to ask for a new link.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberInvites, memberTokens } from '@/db/index.ts';
import { createInvite } from '@/connect/invites.ts';
import { LOOPBACK, call, connect, resetConnectTables } from '@tests/connect/kit';

beforeEach(resetConnectTables);
const use = (code: string) => call(connect(), 'POST', '/api/connect/token', { headers: LOOPBACK, body: { invite: code, name: 'Guest' } });

test('the invite is refused, not spent, and no token is stored', async () => {
  const { code } = createInvite({ tenantId: 'Gold', scope: 'read', createdBy: 'boss@acme.test' });
  const refused = await use(code);
  expect(refused.status).toBe(409);
  expect(refused.body.error).toContain('new invite link');
  expect(db.select().from(memberInvites).get()!.usedAt).toBeNull();
  expect(db.select().from(memberTokens).all()).toHaveLength(0);
});

test('an invite of the lowercased space still mints', async () => {
  const { code } = createInvite({ tenantId: 'gold', scope: 'read', createdBy: 'boss@acme.test' });
  const minted = await use(code);
  expect(minted.status).toBe(200);
  expect(minted.body.tenant).toBe('gold');
});
