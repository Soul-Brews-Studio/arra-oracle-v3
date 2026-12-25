// #3328: host.indexing.docText with no tenant read any tenant's document text. No tenant = the default tenant (#3313).
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openWithAcmeDoc } from './_kit.ts';
import { createHostIndexing } from '@/plugins/sdk/indexing.ts';

let env: Awaited<ReturnType<typeof openWithAcmeDoc>>;
beforeAll(async () => { env = await openWithAcmeDoc(); });
afterAll(() => env.close());

test('no tenant: docText of another tenant\'s document is null', async () => {
  expect(await createHostIndexing().docText('acme-doc')).toBeNull();
  expect(await createHostIndexing().docText('doc-widget')).not.toBeNull(); // the default tenant's own still reads
});
