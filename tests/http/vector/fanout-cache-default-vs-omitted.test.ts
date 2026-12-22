// #3383: no header and "X-Oracle-Tenant: default" use different filters (a rowless hit stays only for no header),
// so they must not share a fanout cache entry.
import { expect, test } from 'bun:test';
import { ask, fanoutIds } from '@tests/_support/vector-tenant-kit.ts';

const DEFAULT = { 'X-Oracle-Tenant': 'default' };

test('no header cached first: explicit default does not get the rowless hit from the cache', async () => {
  const anon = await ask('/api/vector/fanout?q=probeb');
  expect(fanoutIds(anon.text)).toEqual(['def-1', 'rowless-1']);
  const explicit = await ask('/api/vector/fanout?q=probeb', DEFAULT);
  expect(JSON.parse(explicit.text).cached).toBeUndefined();
  expect(fanoutIds(explicit.text)).toEqual(['def-1']);
});

test('explicit default cached first: no header keeps its rowless hit', async () => {
  const explicit = await ask('/api/vector/fanout?q=probea', DEFAULT);
  expect(fanoutIds(explicit.text)).toEqual(['def-1']);
  const anon = await ask('/api/vector/fanout?q=probea');
  expect(JSON.parse(anon.text).cached).toBeUndefined();
  expect(fanoutIds(anon.text)).toEqual(['def-1', 'rowless-1']);
});
