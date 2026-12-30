// #3383: GET /api/vector/fanout with no tenant header answers the default tenant only; never a relic or cedar note.
import { expect, test } from 'bun:test';
import { ask, fanoutIds, RELIC_TEXT } from '@tests/_support/vector-tenant-kit.ts';

test('fanout with no tenant header: default + rowless hits only, no relic text', async () => {
  const res = await ask('/api/vector/fanout?q=note&cache=false');
  expect(res.status).toBe(200);
  expect(fanoutIds(res.text)).toEqual(['def-1', 'rowless-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
});
