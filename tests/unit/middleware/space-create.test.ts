// #3388: the decision of the space-create gate, with the list of spaces handed in. The mounted server is covered in tests/http/space-create/.
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { authAnswersFirst, newSpaceReason, newSpaceRefusal, unknownSpaceReason, SPACES_UNREADABLE } from '@/middleware/space-create.ts';

const master = `master-${randomUUID()}`;
const env = { ORACLE_MCP_HTTP_TOKEN: master };
const known = (ids: string[], complete = true) => () => ({ ids: new Set(ids), complete });
const req = (method: string, headers: Record<string, string> = {}) => new Request('http://localhost:47778/api/learn', { method, headers: { 'x-arra-peer-ip': '127.0.0.1', ...headers } });

test('reads are never refused', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'get']) expect(newSpaceRefusal(req(method), 'ghost', env, known([]))).toBeNull();
});

test('the default space, and no space, are never refused', () => {
  for (const space of [undefined, 'default']) expect(newSpaceRefusal(req('POST'), space, env, known([], false))).toBeNull();
});

test('a write under a known space passes; under an unknown one it is 403', async () => {
  expect(newSpaceRefusal(req('POST'), 'cedar', env, known(['cedar']))).toBeNull();
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    const refused = newSpaceRefusal(req(method), 'ghost', env, known(['cedar']));
    expect(refused?.status).toBe(403);
    expect(await refused!.json()).toEqual({ success: false, error: expect.stringContaining('space "ghost" does not exist on this server; an admin creates it') });
  }
});

test('the master token writes under an unknown space', () => {
  expect(newSpaceRefusal(req('POST', { authorization: `Bearer ${master}` }), 'ghost', env, known([]))).toBeNull();
});

test('an incomplete list refuses a non-admin even for a listed space, and lets the admin on', async () => {
  const refused = newSpaceRefusal(req('POST'), 'cedar', env, known(['cedar'], false));
  expect(refused?.status).toBe(403);
  expect((await refused!.json()).error).toBe(SPACES_UNREADABLE);
  expect(newSpaceRefusal(req('POST', { authorization: `Bearer ${master}` }), 'cedar', env, known(['cedar'], false))).toBeNull();
});

test('unknownSpaceReason: null for default and known ids in any case', () => {
  const spaces = { ids: new Set(['cedar']), complete: true };
  expect(unknownSpaceReason(undefined, spaces)).toBeNull();
  expect(unknownSpaceReason('default', spaces)).toBeNull();
  expect(unknownSpaceReason('Cedar', spaces)).toBeNull();
  expect(unknownSpaceReason('ghost', spaces)).toContain('"ghost"');
});

test('newSpaceReason answers for every method: a read by a non-admin under an unknown space carries the reason', () => {
  for (const method of ['GET', 'HEAD', 'POST']) expect(newSpaceReason(req(method), 'ghost', env, known(['cedar']))).toContain('"ghost"');
  expect(newSpaceReason(req('GET'), 'cedar', env, known(['cedar']))).toBeNull();
  expect(newSpaceReason(req('GET'), 'default', env, known([]))).toBeNull();
  expect(newSpaceReason(req('GET', { authorization: `Bearer ${master}` }), 'ghost', env, known([]))).toBeNull();
});

test('a GET a page on another site sends with an admin login is not the admin', () => {
  const adminEnv = { ARRA_ADMIN_LOGINS: 'boss@acme.test' };
  const login = { host: 'box.tailnet-name.ts.net:47778', 'tailscale-user-login': 'boss@acme.test', 'x-forwarded-for': '100.64.0.7' };
  expect(newSpaceReason(req('GET', { ...login, 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' }), 'ghost', adminEnv, known([]))).toBeNull();
  expect(newSpaceReason(req('GET', { ...login, 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), 'ghost', adminEnv, known([]))).toContain('"ghost"');
});

test('authAnswersFirst: /mcp without the master token; not an open /api path on a server with no key', () => {
  const mcp = (headers: Record<string, string> = {}) => new Request('http://localhost:47778/mcp', { method: 'POST', headers });
  expect(authAnswersFirst(mcp(), env)).toBe(true);
  expect(authAnswersFirst(mcp({ authorization: `Bearer wrong-${randomUUID()}` }), env)).toBe(true);
  expect(authAnswersFirst(mcp({ authorization: `Bearer ${master}` }), env)).toBe(false);
  expect(authAnswersFirst(req('POST'), env)).toBe(false);
});
