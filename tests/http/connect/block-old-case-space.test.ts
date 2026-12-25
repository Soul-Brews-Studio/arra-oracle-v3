// A block an earlier build stored under another case of the space id (`Cedar`) is still the space's block (#3388):
// the person is refused under every case of the id, the admin's list shows the block, and an unblock lifts it.
import { beforeEach, expect, test } from 'bun:test';
import { db, memberBlocks } from '@/db/index.ts';
import { asLogin, asMaster, call, connect, mintFor, resetConnectTables } from '@tests/connect/kit';

const ANN = 'ann@acme.test';
const mint = (space: string) => call(connect(), 'POST', '/api/connect/token', { headers: { ...asLogin(ANN), 'x-oracle-tenant': space }, body: {} });
const members = async () => (await call(connect(), 'GET', '/api/connect/members', { headers: { ...asMaster(), 'x-oracle-tenant': 'cedar' } })).body;

beforeEach(async () => {
  resetConnectTables();
  await mintFor(ANN, { 'x-oracle-tenant': 'cedar' });
  db.insert(memberBlocks).values({ id: 'mb_oldcase', tenantId: 'Cedar', login: ANN, blockedAt: 1, blockedBy: 'boss@acme.test' }).run();
});

test('the person is refused under every case of the space id', async () => {
  for (const space of ['cedar', 'Cedar', 'CEDAR']) {
    const refused = await mint(space);
    expect(refused.status).toBe(403);
    expect(refused.body.error).toContain('removed your access');
  }
});

test('the admin sees the block in the space', async () => {
  expect((await members()).blocked).toEqual([{ login: ANN, blocked_at: 1, blocked_by: 'boss@acme.test' }]);
});

test('an unblock lifts it: the row is stamped, not deleted, and Connect works again', async () => {
  const id = (await members()).members.find((m: { login: string }) => m.login === ANN).id;
  const lifted = await call(connect(), 'POST', `/api/connect/members/${id}/unblock`, { headers: { ...asMaster(), 'x-oracle-tenant': 'cedar' }, body: {} });
  expect(lifted.status).toBe(200);
  const row = db.select().from(memberBlocks).all();
  expect(row).toHaveLength(1);
  expect(row[0]).toMatchObject({ tenantId: 'Cedar', unblockedBy: 'master-token' });
  expect((await mint('cedar')).status).toBe(200);
});

test('a block in another space does not follow', async () => {
  expect((await mint('maple')).status).toBe(200);
});
