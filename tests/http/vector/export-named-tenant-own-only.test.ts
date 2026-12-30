// #3383: GET /api/vector/export for a named tenant never exports another tenant's rows. A named export reads the shared
// store (where every run writes, #3388), so a rowless row there (no document row, no tenant metadata) is nobody's to export.
import { expect, test } from 'bun:test';
import { ask, CEDAR, exportIds, RELIC_TEXT } from '@tests/_support/vector-tenant-kit.ts';

test('export json as cedar: no default or relic row, documents rebuilt in step', async () => {
  const res = await ask('/api/vector/export?format=json&collection=local', CEDAR);
  expect(res.status).toBe(200);
  expect(exportIds(res.text)).toEqual(['cedar-1']); // the shared store: a rowless row is not cedar's (#3388)
  expect(res.text).toContain('cedar note text');
  expect(res.text).not.toContain(RELIC_TEXT);
  expect(res.text).not.toContain('default note text');
});
