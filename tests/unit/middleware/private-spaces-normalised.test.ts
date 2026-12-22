// #3383: ORACLE_PRIVATE_SPACES is normalised once, lowercased: 'Default' and '*' are never private in any case, and a
// private id matches its space in any case, so every layer (middleware, SQL filters, indexer checks) agrees.
import { expect, test } from 'bun:test';
import { isPrivateSpace, notPrivateSql, privateSpaces } from '@/middleware/private-spaces.ts';

test('Default / DEFAULT / * are ignored; Relic2 is the private space relic2', () => {
  expect([...privateSpaces('Default,DEFAULT, * ,Relic2')]).toEqual(['relic2']);
  expect(isPrivateSpace('Default', 'Default,Relic2')).toBe(false);
  expect(isPrivateSpace('relic2', 'Default,Relic2')).toBe(true);
  expect(isPrivateSpace('RELIC2', 'Default,Relic2')).toBe(true);
});

test('the all-spaces SQL filter compares lowercased tenant ids', () => {
  expect(notPrivateSql('d', 'Relic2')).toEqual({ clause: 'AND lower(d.tenant_id) NOT IN (?)', params: ['relic2'] });
});
