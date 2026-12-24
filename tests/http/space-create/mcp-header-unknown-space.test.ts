// #3388 on POST /mcp at the fetch gate. A caller with no credential gets the route's own 401, whatever space it names
// (no-credential-same-answer-mcp.test.ts). The master token is the admin and passes the gate. A member token passes it
// too, whatever header it sends: the header names nothing for it (its own space is decided per tool call, see
// mcp-member-unknown-space.test.ts).
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const master = secret('master');
const server = await mount({ ORACLE_MCP_HTTP_TOKEN: master });
const { mintMemberToken } = await import('@/connect/store.ts');
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } };
const mcp = (headers: Record<string, string>) => server.ask('POST', '/mcp', { accept: 'application/json, text/event-stream', ...headers }, init);
const gateAnswered = (res: { status: number; json: any }) => res.status === 403 && String(res.json?.error ?? '').includes('does not exist on this server');

test('no credential, unknown space: the bearer check answers 401, no session opens', async () => {
  const res = await mcp(asSpace('ghost-co'));
  expect(res.status, res.text).toBe(401);
  expect(res.headers.get('mcp-session-id')).toBeNull();
});

test('the master token under an unknown space passes the gate', async () => {
  const res = await mcp({ ...asSpace('ghost-co'), ...bearer(master) });
  expect(gateAnswered(res)).toBe(false);
  expect(res.status, res.text).toBe(200);
});

test('a member token passes the gate whatever space its header names', async () => {
  server.addSpaceRow('row-co');
  const member = mintMemberToken({ login: 'ann@acme.test', displayName: 'Ann', tenantId: 'row-co', scope: 'write', createdBy: 'test' });
  const res = await mcp({ ...asSpace('ghost-co'), ...bearer(member.token) });
  expect(gateAnswered(res)).toBe(false);
  expect(res.status, res.text).toBe(200);
});

test('nothing was created', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
