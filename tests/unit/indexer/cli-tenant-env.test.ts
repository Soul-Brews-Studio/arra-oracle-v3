// The indexer CLI takes its space from ORACLE_TENANT_ID under the same rule as a tenant header (#3388): a malformed id
// is refused before anything is indexed, and another case of an id is the one lowercased space.
import { expect, test } from 'bun:test';
import { indexerTenant } from '@/indexer/cli.ts';

test('no ORACLE_TENANT_ID is the default space', () => {
  expect(indexerTenant({})).toBeUndefined();
  expect(indexerTenant({ ORACLE_TENANT_ID: '   ' })).toBeUndefined();
});

test('Blue is blue', () => {
  expect(indexerTenant({ ORACLE_TENANT_ID: ' Blue ' })).toBe('blue');
});

test('an id a header would refuse is refused here', () => {
  for (const bad of ['../blue', 'a/b', '*', 'constructor', 'blue river', '-blue']) {
    expect(() => indexerTenant({ ORACLE_TENANT_ID: bad })).toThrow('not a valid space id');
  }
});
