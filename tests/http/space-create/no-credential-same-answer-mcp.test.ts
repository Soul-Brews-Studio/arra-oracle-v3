// #3388 on POST /mcp: the route checks its bearer before anything else, so a caller with no credential (or a wrong one)
// gets that 401 for every space id and learns nothing about which ids exist. No session opens, nothing is stored.
import { expect, test } from 'bun:test';
import { asSpace, bearer, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
server.addSpaceRow('hush');
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '0.0.0' } } };
const mcp = (headers: Record<string, string>) => server.ask('POST', '/mcp', { accept: 'application/json, text/event-stream', ...headers }, init);

test('no credential: the same 401 for a space that exists and one that does not', async () => {
  const known = await mcp(asSpace('hush'));
  const unknown = await mcp(asSpace('nope'));
  expect(known.status, known.text).toBe(401);
  expect([unknown.status, unknown.text]).toEqual([known.status, known.text]);
  expect(unknown.headers.get('mcp-session-id')).toBeNull();
});

test('a wrong bearer: 401 for both', async () => {
  const wrong = bearer(secret('wrong'));
  expect((await mcp({ ...asSpace('hush'), ...wrong })).status).toBe(401);
  expect((await mcp({ ...asSpace('nope'), ...wrong })).status).toBe(401);
});

test('no space was made', () => {
  expect(server.rows('nope')).toEqual([0, 0]);
});
