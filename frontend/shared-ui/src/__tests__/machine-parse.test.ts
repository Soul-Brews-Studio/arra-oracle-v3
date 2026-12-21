// The Studio reads machine.{name,tailnet} from health and builds a URL from it, so it takes only a name and a DNS name.
import { expect, test } from 'bun:test';
import { openByNameUrl, parseMachine, portOf, tailnetUrl } from '../machine';

test('a health body with a machine block parses; one without (an older server) is null', () => {
  expect(parseMachine({ machine: { name: 'm5', tailnet: 'm5.tail1234.ts.net' } })).toEqual({ name: 'm5', tailnet: 'm5.tail1234.ts.net' });
  expect(parseMachine({ machine: { name: 'm5', tailnet: null } })).toEqual({ name: 'm5', tailnet: null });
  for (const body of [{}, null, undefined, 'x', { machine: {} }, { machine: { name: '' } }, { machine: { name: 7 } }]) expect(parseMachine(body)).toBeNull();
});

test('a tailnet that is an address, or not a DNS name, becomes null; a trailing dot goes', () => {
  for (const tailnet of ['100.84.206.23', '192.168.1.20', 'fd7a:115c::1', 'a b.ts.net', 'https://x.ts.net', 'x']) expect(parseMachine({ machine: { name: 'm5', tailnet } })?.tailnet, tailnet).toBeNull();
  expect(parseMachine({ machine: { name: 'm5', tailnet: 'M5.tail1234.ts.net.' } })?.tailnet).toBe('m5.tail1234.ts.net');
});

test('the URL takes the port of the connected host, however it is written', () => {
  expect(portOf('localhost:47790')).toBe('47790');
  expect(portOf('http://m5:47778/')).toBe('47778');
  expect(portOf('https://oracle.example.com')).toBeNull();
  const machine = { name: 'm5', tailnet: 'm5.tail1234.ts.net' };
  expect(tailnetUrl(machine, 'localhost:47790')).toBe('https://m5.tail1234.ts.net:47790');
  expect(tailnetUrl(machine, 'oracle.example.com')).toBe('https://m5.tail1234.ts.net');
  expect(tailnetUrl({ name: 'm5', tailnet: null }, 'localhost:47790')).toBeNull();
  expect(openByNameUrl(machine, 'localhost:47790', 'm5.local')).toBeNull();
});
