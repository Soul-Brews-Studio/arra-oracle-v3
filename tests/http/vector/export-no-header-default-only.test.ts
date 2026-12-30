// #3383: GET /api/vector/export with no tenant header exports the default tenant's rows only.
import { expect, test } from 'bun:test';
import { ask, exportIds, RELIC_TEXT } from '@tests/_support/vector-tenant-kit.ts';

test('export json with no tenant header: default + rowless, text and ids in step, no relic', async () => {
  const res = await ask('/api/vector/export?format=json&collection=local');
  expect(res.status).toBe(200);
  expect(exportIds(res.text)).toEqual(['def-1', 'rowless-1']);
  expect(res.text).not.toContain(RELIC_TEXT);
  expect(res.text).not.toContain('cedar note text');
});
