// #3388: an invite names its own space, so a person can use one while the browser still sends the id of a space this
// server does not know: the token is for the invite's space. Without an invite code the token would be minted for the
// header's space, and that stays 403.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master });
server.addSpaceRow('row-co');
const ghost = asSpace('ghost-co');
const TOKEN_ROUTE = '/api/v1/connect/token';

test('a valid invite for a known space is used under an unknown header space', async () => {
  const made = await server.ask('POST', '/api/v1/connect/invites', { ...asSpace('row-co'), ...bearer(master) }, {});
  expect(made.status, made.text).toBe(200);
  const res = await server.ask('POST', TOKEN_ROUTE, ghost, { invite: made.json.code, name: 'Zed' });
  expect(res.status, res.text).toBe(200);
  expect(res.json.tenant).toBe('row-co');
  expect(typeof res.json.token).toBe('string');
});

test('a wrong code is answered by the invite check, not by the gate', async () => {
  const res = await server.ask('POST', TOKEN_ROUTE, ghost, { invite: 'nope', name: 'Zed' });
  expect(res.status, res.text).toBe(401);
  expect(res.json.error).toContain('invite link is not valid');
});

test('no invite code, or an empty one: 403, the space does not exist', async () => {
  for (const body of [{}, { name: 'Zed' }, { invite: '  ', name: 'Zed' }, { invite: 7, name: 'Zed' }]) {
    const res = await server.ask('POST', TOKEN_ROUTE, ghost, body);
    expect([JSON.stringify(body), res.status]).toEqual([JSON.stringify(body), 403]);
    expect(res.json.error).toContain('space "ghost-co" does not exist on this server');
  }
});

test('no space was made, and no token for it', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
  expect((server.dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM member_tokens WHERE tenant_id = 'ghost-co'").get() as { n: number }).n).toBe(0);
});
