// An index's tokenEnv is sent as a Bearer to the index's host. It must never name a server credential (#3388).
import { expect, test } from 'bun:test';
import { SERVER_CREDENTIAL_ENV, checkNewIndex } from '@/catalog/index-config.ts';

const body = (tokenEnv: string) => ({ name: 'zz', url: 'https://example.invalid/index.json', tokenEnv });

for (const name of ['ORACLE_MCP_HTTP_TOKEN', 'ARRA_API_KEY', 'ARRA_API_TOKEN', 'ARRA_ADMIN_LOGINS', 'ORACLE_TENANT_TOKENS', 'MY_MCP_TOKEN']) {
  test(`${name} is refused as a tokenEnv`, () => {
    const result = checkNewIndex(body(name));
    expect(result.ok).toBe(false);
    expect(SERVER_CREDENTIAL_ENV.test(name)).toBe(true);
  });
}

test('an index token of its own is accepted', () => {
  expect(checkNewIndex(body('ARRA_FLEET_INDEX_TOKEN')).ok).toBe(true);
  expect(checkNewIndex(body('FLEET_INDEX_TOKEN')).ok).toBe(true);
});
