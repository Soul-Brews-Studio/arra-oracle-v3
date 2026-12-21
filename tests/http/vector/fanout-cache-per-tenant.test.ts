// #3383: the fanout result cache is per tenant: one tenant's cached answer is never served to another.
import { expect, test } from 'bun:test';
import { ask, CEDAR, fanoutIds } from '@tests/_support/vector-tenant-kit.ts';

test('a cedar answer cached first is not served to the no-header reader, and vice versa', async () => {
  const cedar = await ask('/api/vector/fanout?q=cachedq', CEDAR);
  expect(fanoutIds(cedar.text)).toEqual(['cedar-1']);
  const anon = await ask('/api/vector/fanout?q=cachedq');
  expect(fanoutIds(anon.text)).toEqual(['def-1', 'rowless-1']);
  expect(JSON.parse(anon.text).cached).toBeUndefined();
  const cedarAgain = await ask('/api/vector/fanout?q=cachedq', CEDAR);
  expect(JSON.parse(cedarAgain.text).cached).toBe(true);
  expect(fanoutIds(cedarAgain.text)).toEqual(['cedar-1']);
});
