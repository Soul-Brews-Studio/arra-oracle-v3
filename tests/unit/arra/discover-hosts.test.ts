// What `arra discover --hosts` may name: a host name or an IP address, with a port of its own or not. Judged by the addresses that are asked.
import { expect, test } from 'bun:test';
import { discoverHubs, type TailnetNetwork } from '@/arra/discover.ts';

const asked: string[] = [];
const net: TailnetNetwork = { hosts: () => ['zz-listed'], ask: async (url) => { asked.push(url); return Response.json({ hub: 'zz' }); } };
const ask = async (hosts: unknown, port?: number) => { asked.length = 0; await discoverHubs({ hosts: hosts as string, port }, net); return asked.map((url) => url.replace('http://', '').replace('/api/v1/federation/hub', '')); };

test('a name, an address, each with and without a port', async () => {
  for (const [given, sent] of [
    ['zz-hub', 'zz-hub:5'], ['ZZ_hub', 'ZZ_hub:5'], ['box.tailnet-name.ts.net', 'box.tailnet-name.ts.net:5'], ['box.tailnet-name.ts.net.', 'box.tailnet-name.ts.net.:5'], ['zz-hub:7', 'zz-hub:7'], ['zz-hub:65535', 'zz-hub:65535'],
    ['100.64.0.7', '100.64.0.7:5'], ['100.64.0.7:1', '100.64.0.7:1'], ['fd7a:115c:a1e0::7', '[fd7a:115c:a1e0::7]:5'], ['[fd7a:115c:a1e0::7]', '[fd7a:115c:a1e0::7]:5'], ['[fd7a:115c:a1e0::7]:9', '[fd7a:115c:a1e0::7]:9'], [' zz-hub , 100.64.0.7:1 ,', 'zz-hub:5 100.64.0.7:1'],
  ] as const) expect([given, (await ask(given, 5)).join(' ')]).toEqual([given, sent]);
  expect(await ask(['zz-a', 'zz-b:7'], 5)).toEqual(['zz-a:5', 'zz-b:7']);
  expect([await ask(undefined, 5), await ask('', 5)]).toEqual([['zz-listed:5'], []]);
});

test('anything else is refused, and the good name beside it is not asked either', async () => {
  for (const bad of ['zz/x', 'zz:7/x', 'zz:7?x', 'zz:7#', 'zz?x', 'zz#', 'zz\\x', 'zz@zz', 'zz:zz@zz', 'http://zz', '//zz', 'zz zz', 'zz\tzz', 'zz%2Fx', 'zz:', ':7', 'zz:0', 'zz:65536', 'zz:123456', 'zz:-1', 'zz:7:7', 'zz:x',
    '-zz', 'zz-', 'zz..zz', '.zz', '.', `${'z'.repeat(64)}`, `${'zz.'.repeat(90)}zz`, '127.1', '2130706433', '0x7f000001', '0x7f.1', '1.2.3.4.5', '999.1.1.1', '100.64.0.07', '[::1', '::1]', '[zz]:7', '[::1]x', '[::1]:', 'fe80::1%en0', '[fe80::1%en0]', '::1:zz', 'zü']) {
    for (const hosts of [bad, ['zz-good', bad]]) expect([hosts, await ask(hosts, 5).catch((error: Error) => error.message.slice(0, 6)), asked]).toEqual([hosts, 'hosts:', []]);
  }
  for (const odd of [5, {}, true, [5], [null], [['zz']]]) expect([odd, await ask(odd, 5).catch((error: Error) => error.message.slice(0, 6)), asked]).toEqual([odd, 'hosts:', []]);
  for (const port of [0, -1, 1.5, 65536, Number.NaN, Number.POSITIVE_INFINITY]) expect([port, await ask('zz', port).catch((error: Error) => error.message.slice(0, 5)), asked]).toEqual([port, 'port:', []]);
});
