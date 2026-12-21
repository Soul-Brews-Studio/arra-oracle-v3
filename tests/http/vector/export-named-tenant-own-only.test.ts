// #3383: GET /api/vector/export for a named tenant exports that tenant's own rows only.
import { expect, test } from 'bun:test';
import { ask, CEDAR, exportIds, RELIC_TEXT } from '@tests/_support/vector-tenant-kit.ts';

test('export json as cedar: cedar-1 only, documents rebuilt in step', async () => {
  const res = await ask('/api/vector/export?format=json&collection=local', CEDAR);
  expect(res.status).toBe(200);
  expect(exportIds(res.text)).toEqual(['cedar-1']);
  expect(res.text).toContain('cedar note text');
  expect(res.text).not.toContain(RELIC_TEXT);
  expect(res.text).not.toContain('default note text');
});
