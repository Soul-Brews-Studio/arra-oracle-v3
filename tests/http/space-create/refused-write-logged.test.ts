// #3388: through the whole fetch chain, a refused write is one warn line with the method, path, space and reason and not the body.
import { afterAll, expect, spyOn, test } from 'bun:test';
import { asSpace, mount, secret } from '@tests/_support/space-create-kit.ts';

const server = await mount({ ORACLE_MCP_HTTP_TOKEN: secret('master') });
const warn = spyOn(console, 'warn').mockImplementation(() => {});
afterAll(() => warn.mockRestore());
const lines = () => warn.mock.calls.map((call) => String(call[0])).filter((line) => line.includes('space-create refused'));
const from = (peer: string) => ({ ...asSpace('ghost-co'), 'x-arra-peer-ip': peer });

test('a refused write leaves one line: method, path, space, reason, no body', async () => {
  const res = await server.ask('POST', '/api/v1/learn', from('100.64.0.21'), { pattern: 'words only the body holds' });
  expect(res.status, res.text).toBe(403);
  expect(lines()).toHaveLength(1);
  expect(lines()[0]).toContain('POST /api/learn 403 space-create refused [space ghost-co] space "ghost-co" does not exist on this server');
  expect(lines()[0]).not.toContain('words only the body holds');
});

test('a write into the default space is not logged', async () => {
  const before = lines().length;
  expect((await server.learn({ 'x-arra-peer-ip': '100.64.0.21' })).status).toBe(200);
  expect(lines()).toHaveLength(before);
});

test('nothing was stored and no space was made', () => {
  expect(server.rows('ghost-co')).toEqual([0, 0]);
});
