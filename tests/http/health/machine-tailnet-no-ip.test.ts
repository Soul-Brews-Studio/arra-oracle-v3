// machine.tailnet is a DNS name, without its trailing dot, and never an address: a LAN, tailnet or public IP in
// Self.DNSName (or anywhere in it) is dropped to null rather than published.
import { expect, test } from 'bun:test';
import { readTailnetName } from '@/runtime/machine.ts';

const answer = (DNSName: string) => async () => JSON.stringify({ Self: { DNSName, TailscaleIPs: ['100.64.0.7'] } });

test('the DNS name loses its trailing dot (and its case)', async () => {
  expect(await readTailnetName(answer('M5.tail1234.ts.net.'))).toBe('m5.tail1234.ts.net');
});

test('an address is never returned, v4 or v6, with or without a trailing dot', async () => {
  for (const ip of ['100.84.206.23', '100.84.206.23.', '192.168.1.20', '203.0.113.9', 'fd7a:115c:a1e0::1', '[fd7a:115c::1]', 'host.100.84.206.23']) {
    expect(await readTailnetName(answer(ip)), ip).toBeNull();
  }
});

test('the TailscaleIPs list is never read into the answer', async () => {
  const name = await readTailnetName(answer('m5.tail1234.ts.net.'));
  expect(name).not.toMatch(/\d+\.\d+\.\d+\.\d+/);
  expect(name).not.toContain('100.64.0.7');
});
