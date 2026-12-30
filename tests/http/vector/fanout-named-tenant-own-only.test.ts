// #3383: GET /api/vector/fanout for a named tenant answers that tenant's own documents only.
import { expect, test } from 'bun:test';
import { ask, CEDAR, fanoutIds, RELIC_TEXT } from '@tests/_support/vector-tenant-kit.ts';

test('fanout as cedar: cedar-1 only', async () => {
  const res = await ask('/api/vector/fanout?q=note&cache=false', CEDAR);
  expect(res.status).toBe(200);
  expect(fanoutIds(res.text)).toEqual(['cedar-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
});
