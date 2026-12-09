/** 2026-12-09: the hosted Studio said "needs a local MCP" while Chrome's Local Network Access blocked it. */
import { expect, test } from 'bun:test';
import { localNetworkPermission, needsLocalNetwork } from '../local-network';

test('an https page reaching a loopback, LAN or tailnet host needs the permission', () => {
  for (const h of ['127.0.0.1:47790', 'http://localhost:47778', '192.168.1.5:47778', '10.0.0.2', '172.20.1.1', '100.84.1.2', 'm5.local:47778']) {
    expect(needsLocalNetwork(h, 'https:')).toBe(true);
  }
});

test('a public host, or a page that is not https, does not', () => {
  expect(needsLocalNetwork('https://oracle.example.com', 'https:')).toBe(false);
  expect(needsLocalNetwork('8.8.8.8', 'https:')).toBe(false);
  expect(needsLocalNetwork('127.0.0.1:47790', 'http:')).toBe(false);
});

test('reads the permission under either name Chrome has used', async () => {
  const seen: string[] = [];
  const perms = { query: async ({ name }: { name: string }) => {
    seen.push(name);
    if (name === 'local-network-access') throw new TypeError('unknown name');
    return { state: 'denied' };
  } };
  expect(await localNetworkPermission(perms)).toBe('denied');
  expect(seen).toEqual(['local-network-access', 'local-network']);
});

test('a browser without the permission says unknown, so the gate keeps its old message', async () => {
  expect(await localNetworkPermission(undefined)).toBe('unknown');
  expect(await localNetworkPermission({ query: async () => { throw new TypeError('x'); } })).toBe('unknown');
});

test('the unreachable page names both browser causes: an extension blocker and Local network access', async () => {
  const src = await Bun.file(new URL('../BackendGate.tsx', import.meta.url)).text();
  expect(src).toContain('ERR_BLOCKED_BY_CLIENT');
  expect(src).toContain('Block Outsider Intrusion');
  expect(src).toContain('Local network access');
});
