// #3383: only lancedb / sqlite-vec stores are tenant-scoped (tenantDataPath). A named tenant exporting a proxy
// collection reads the SHARED store, so a rowless row there is not its own and must not be exported.
import { expect, test } from 'bun:test';
import { ask, CEDAR, exportIds } from '@tests/_support/vector-tenant-kit.ts';

test('named export from a proxy collection: only cedar-owned ids, no rowless row', async () => {
  const res = await ask('/api/vector/export?format=json&collection=remote', CEDAR);
  expect(res.status).toBe(200);
  expect(exportIds(res.text)).toEqual(['cedar-1']);
});

test('named export from a lancedb collection reads the shared store too: no rowless row (#3388)', async () => {
  const res = await ask('/api/vector/export?format=json&collection=local', CEDAR);
  expect(exportIds(res.text)).toEqual(['cedar-1']);
});
