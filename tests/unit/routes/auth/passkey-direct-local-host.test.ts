// isDirectLocal (the setup-code gate) must refuse a DNS-rebound page: loopback peer, but the page's own name in Host (#3388).
import { expect, test } from 'bun:test';
import { PEER_IP_HEADER } from '@/arra/net.ts';
import { isDirectLocal } from '@/routes/auth/passkey-model.ts';

const req = (host?: string) => new Request('http://local/api/auth/passkey/setup-code', { headers: { [PEER_IP_HEADER]: '127.0.0.1', ...(host ? { host } : {}) } });

test('a loopback Host is the owner', () => {
  for (const host of ['localhost:47778', '127.0.0.1:47778', '[::1]:47778']) expect(isDirectLocal(null, req(host))).toBe(true);
});
test('a rebound page keeps its own Host and is refused', () => {
  expect(isDirectLocal(null, req('attacker.example:47778'))).toBe(false);
});
test('no Host at all (an in-process call) is unchanged', () => {
  expect(isDirectLocal(null, req())).toBe(true);
});
