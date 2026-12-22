/** #3388: a direct loopback caller holding the master Bearer is the /api/arra owner on any Host; without it a foreign Host is refused. */
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isOwnerRequest } from '@/routes/arra/guard.ts';

const keys = ['ARRA_API_TOKEN', 'ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_KEY', 'ARRA_ADMIN_LOGINS'] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of keys) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.ARRA_API_TOKEN = 'master-for-test';
});
afterEach(() => { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

const req = (headers: Record<string, string>, peer = '127.0.0.1') =>
  new Request('http://local/api/arra/status', { headers: { [PEER_IP_HEADER]: peer, ...headers } });

test('the master Bearer from this machine is the owner on a Host that is not loopback', () => {
  expect(isOwnerRequest(req({ host: 'mybox.internal:47778', authorization: 'Bearer master-for-test' }))).toBe(true);
});

test('the same Host without the Bearer, or with a wrong one, is refused', () => {
  expect(isOwnerRequest(req({ host: 'mybox.internal:47778' }))).toBe(false);
  expect(isOwnerRequest(req({ host: 'mybox.internal:47778', authorization: 'Bearer wrong' }))).toBe(false);
});

test('the Bearer does not make a peer that is not loopback the owner, and a cross-site page stays refused', () => {
  expect(isOwnerRequest(req({ host: 'mybox.internal:47778', authorization: 'Bearer master-for-test' }, '100.64.0.9'))).toBe(false);
  expect(isOwnerRequest(req({ host: 'mybox.internal:47778', authorization: 'Bearer master-for-test', origin: 'https://evil.example' }))).toBe(false);
});
