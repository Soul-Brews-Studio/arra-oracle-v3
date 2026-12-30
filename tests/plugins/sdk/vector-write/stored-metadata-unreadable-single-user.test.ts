/** #3388: on a single-user server the default space still writes over a rowless vector whose stored metadata cannot be read: no other space can have written it. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('null metadata under a rowless id: the default space of a single-user server writes it', async () => {
  const held = stampedStore({ 'memory:t': null as never }, { readsById: false, exports: true });
  await (await createHostVector('p', true).connect()).addDocuments([{ id: 'memory:t', document: 'mine', metadata: {} }]);
  expect(held.get('memory:t')).toMatchObject({ document: 'mine', metadata: { tenant_id: 'default' } });
});
