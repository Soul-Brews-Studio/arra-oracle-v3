/** One definition of "a named space" (#3388): token entry, API-key entry, tenants row, private-list entry. */
import { expect, test } from 'bun:test';
import { isNamedSpace, namedSpaces, namedSpacesExist } from '@/middleware/named-spaces.ts';

const none = () => [] as string[];
const secret = () => ['made', 'up', 'value'].join('-'); // not a real credential

test('a server with no configuration and no stored row has no named space', () => {
  expect(namedSpaces({}, none)).toEqual({ ids: new Set(), complete: true });
  expect(namedSpacesExist({}, none)).toBe(false);
});

test('the default space and the all-spaces entry are never named', () => {
  const env = { ORACLE_TENANT_TOKENS: JSON.stringify({ '*': secret(), default: secret() }) };
  expect(namedSpaces(env, () => ['default', 'Default']).ids.size).toBe(0);
  expect(namedSpacesExist(env, () => ['default'])).toBe(false);
});

test('each of the four sources names a space, with one lowercased id per space', () => {
  expect([...namedSpaces({ ORACLE_TENANT_TOKENS: JSON.stringify({ Cedar: secret() }) }, none).ids]).toEqual(['cedar']);
  expect([...namedSpaces({ ORACLE_TENANT_API_KEYS: `maple=${secret()}` }, none).ids]).toEqual(['maple']);
  expect([...namedSpaces({ ORACLE_PRIVATE_SPACES: ' Vault ' }, none).ids]).toEqual(['vault']);
  expect([...namedSpaces({}, () => ['Birch', 'birch ']).ids]).toEqual(['birch']);
  const all = namedSpaces({ ORACLE_TENANT_TOKENS: JSON.stringify({ cedar: secret() }), ORACLE_PRIVATE_SPACES: 'vault' }, () => ['birch', 'CEDAR']);
  expect([...all.ids].sort()).toEqual(['birch', 'cedar', 'vault']);
  expect(all.complete).toBe(true);
  expect(isNamedSpace('BIRCH', all)).toBe(true);
  expect(isNamedSpace('default', all)).toBe(false);
  expect(isNamedSpace(undefined, all)).toBe(false);
});

test('a config that does not parse counts as "has named spaces"', () => {
  const known = namedSpaces({ ORACLE_TENANT_TOKENS: '{not json' }, none);
  expect(known.complete).toBe(false);
  expect(namedSpacesExist({ ORACLE_TENANT_TOKENS: '{not json' }, none)).toBe(true);
  expect(namedSpacesExist({ ORACLE_TENANT_API_KEYS: 'no-equals-sign' }, none)).toBe(true);
});

test('stored rows that cannot be read count as "has named spaces"; what could be read is kept', () => {
  const broken = () => { throw new Error('disk I/O error'); };
  const known = namedSpaces({ ORACLE_PRIVATE_SPACES: 'vault' }, broken);
  expect(known.complete).toBe(false);
  expect([...known.ids]).toEqual(['vault']);
  expect(namedSpacesExist({}, broken)).toBe(true);
});
