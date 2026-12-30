/** #3388: a loopback request that came through `tailscale serve` (tailscale-user-* / forwarding headers) is a tailnet user, not the box owner. */
import { afterEach, describe, expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isOwnerRequest, writeRefusal } from '@/routes/arra/guard.ts';

const saved = { logins: process.env.ARRA_ADMIN_LOGINS, master: process.env.ORACLE_MCP_HTTP_TOKEN };
afterEach(() => {
  for (const [key, value] of [['ARRA_ADMIN_LOGINS', saved.logins], ['ORACLE_MCP_HTTP_TOKEN', saved.master]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

const req = (headers: Record<string, string>, method = 'GET') =>
  new Request('http://local/api/arra/hub/invite', { method, headers: { [PEER_IP_HEADER]: '127.0.0.1', ...headers } });

describe('isOwnerRequest behind tailscale serve', () => {
  test('a tailnet login relayed from loopback is not the owner', () => {
    expect(isOwnerRequest(req({ 'tailscale-user-login': 'guest@acme.test' }))).toBe(false);
  });
  test('forwarding headers alone (Funnel, a reverse proxy) are not the owner either', () => {
    for (const header of ['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip']) {
      expect(isOwnerRequest(req({ [header]: '203.0.113.9' }))).toBe(false);
    }
  });
  test('a listed admin login is the owner, and writes only from the own page of Studio', () => {
    process.env.ARRA_ADMIN_LOGINS = 'boss@acme.test';
    const boss = { 'tailscale-user-login': 'boss@acme.test' };
    expect(isOwnerRequest(req(boss))).toBe(true);
    const studio = req({ ...boss, 'sec-fetch-site': 'same-origin', 'x-requested-with': 'arra-studio' }, 'POST');
    expect([isOwnerRequest(studio), writeRefusal(studio)]).toEqual([true, null]);
    for (const plain of [{}, { 'sec-fetch-site': 'same-origin' }, { 'x-requested-with': 'arra-studio' }] as Record<string, string>[]) expect(writeRefusal(req({ ...boss, ...plain }, 'POST'))?.status).toBe(403);
    expect(isOwnerRequest(req({ ...boss, 'sec-fetch-site': 'cross-site' }, 'POST'))).toBe(false);
    expect(isOwnerRequest(req({ 'tailscale-user-login': 'guest@acme.test' }))).toBe(false);
  });
  test('the master token relayed from loopback is the owner', () => {
    process.env.ORACLE_MCP_HTTP_TOKEN = 'master-for-test';
    expect(isOwnerRequest(req({ 'x-forwarded-for': '100.64.0.9', authorization: 'Bearer master-for-test' }))).toBe(true);
    expect(isOwnerRequest(req({ 'x-forwarded-for': '100.64.0.9', authorization: 'Bearer wrong' }))).toBe(false);
  });
  test('a direct local curl is unchanged', () => {
    expect(isOwnerRequest(req({}))).toBe(true);
  });
  test('ARRA_API_KEY relayed is the owner like any master credential', () => {
    const keyOnly = process.env.ARRA_API_KEY;
    delete process.env.ORACLE_MCP_HTTP_TOKEN;
    process.env.ARRA_API_KEY = 'key-for-test';
    try {
      expect(isOwnerRequest(req({ 'x-forwarded-for': '100.64.0.9', authorization: 'Bearer key-for-test' }))).toBe(true);
    } finally { if (keyOnly === undefined) delete process.env.ARRA_API_KEY; else process.env.ARRA_API_KEY = keyOnly; }
  });
});

describe('isOwnerRequest and a DNS-rebound page', () => {
  test('a foreign Host with no Origin is not the owner', () => {
    expect(isOwnerRequest(req({ host: 'evil.example:47778', 'sec-fetch-site': 'same-origin' }))).toBe(false);
  });
  test('a loopback Host, or no Host, is the owner', () => {
    for (const host of ['127.0.0.1:47778', 'localhost:47778', '[::1]:47778']) expect(isOwnerRequest(req({ host }))).toBe(true);
    expect(isOwnerRequest(req({}))).toBe(true);
  });
});
