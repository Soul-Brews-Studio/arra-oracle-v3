// ORACLE_TENANT_TOKENS holds one entry per space whatever case it is written in (#3388).
import { expect, test } from 'bun:test';
import { parseTenantTokens } from '@/middleware/tenant.ts';

test('an entry in another case is its space\'s entry', () => {
  expect(parseTenantTokens('Blue=blue-token,*=shared')).toEqual({ blue: 'blue-token', '*': 'shared' });
  expect(parseTenantTokens('{"Default":"d"}')).toEqual({ default: 'd' });
});

test('one space listed twice with two tokens is refused; the same token twice is one entry', () => {
  expect(() => parseTenantTokens('Blue=a,blue=b')).toThrow('invalid tenant token config');
  expect(parseTenantTokens('Blue=a,blue=a')).toEqual({ blue: 'a' });
});
