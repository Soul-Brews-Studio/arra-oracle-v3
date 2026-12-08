import { expect, test } from 'bun:test';
import { PORT } from '@/config.ts';
import { selfBaseUrl } from '@/plugins/embedder-registration.ts';

test('the endpoint base is this server reached from inside: loopback by default and for a wildcard bind, the bound address otherwise', () => {
  expect(selfBaseUrl({})).toBe(`http://127.0.0.1:${PORT}`);
  expect(selfBaseUrl({ ORACLE_HOST: '0.0.0.0' })).toBe(`http://127.0.0.1:${PORT}`);
  expect(selfBaseUrl({ ORACLE_HOST: '::' })).toBe(`http://127.0.0.1:${PORT}`);
  expect(selfBaseUrl({ ORACLE_HOST: '100.64.0.9' })).toBe(`http://100.64.0.9:${PORT}`);
  expect(selfBaseUrl({ ORACLE_HOST: '::1' })).toBe(`http://[::1]:${PORT}`);
});
