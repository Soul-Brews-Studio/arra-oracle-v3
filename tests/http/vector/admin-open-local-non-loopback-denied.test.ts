// Open local mode never opens for a caller whose socket peer is not on this machine.
import { expect, test } from 'bun:test';
import { write } from './admin-kit.ts';

test('open local mode: a LAN peer is refused', async () => {
  expect((await write({}, { 'x-arra-peer-ip': '192.168.1.20' })).status).toBe(401);
});

test('open local mode: a loopback hop through a Cloudflare tunnel is refused', async () => {
  expect((await write({}, { 'x-arra-peer-ip': '127.0.0.1', 'cf-ray': 'abc' })).status).toBe(401);
});

test('private spaces switch open local mode off', async () => {
  expect((await write({ ORACLE_PRIVATE_SPACES: 'relic' }, { 'x-arra-peer-ip': '127.0.0.1' })).status).toBe(401);
});
