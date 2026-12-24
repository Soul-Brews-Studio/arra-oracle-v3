// POST /api/indexer/vaults/ingest refuses a project the scan did not find under the server's roots: no path from the client.
import { afterAll, expect, test } from 'bun:test';
import { ingestKit } from './vaults-ingest-kit.ts';

const kit = await ingestKit();
afterAll(kit.cleanup);

test('a project the scan did not find is a 400 and nothing is indexed', async () => {
  const res = await kit.post({ projects: ['github.com/acme/one-oracle', '/etc'] });
  expect(res.status).toBe(400);
  expect(await res.json()).toMatchObject({ ok: false, unknown: ['/etc'] });
  expect(kit.files('default')).toEqual([]);
});

test('an empty pick is a 400', async () => {
  expect((await kit.post({ projects: [] })).status).toBe(400);
});
