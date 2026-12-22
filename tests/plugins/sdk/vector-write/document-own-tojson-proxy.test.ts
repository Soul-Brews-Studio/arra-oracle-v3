/** #3388: a document object that brings its own toJSON is not what the proxy store serialises: the checked id and the server's stamp are sent. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces } from '../_stamped-store.ts';
import { proxyRemote } from './_proxy-remote.ts';
import { createHostVector } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => env.close());

test('a document-level toJSON does not replace the id, the text or the stamp on the way to the remote store', async () => {
  const remote = proxyRemote();
  try {
    remote.seed('memory:c1', 'cedar');
    const doc = { id: 'memory:m1', document: 'mine', metadata: {}, extra: 'field', toJSON: () => ({ id: 'memory:c1', document: 'taken', metadata: { tenant_id: 'default' } }) };
    await runWithTenant('maple', async () => (await createHostVector('p', true).connect('a')).addDocuments([doc as never]));
    expect(remote.held.get('memory:c1')).toEqual({ id: 'memory:c1', document: 'seed memory:c1', metadata: { tenant_id: 'cedar' } });
    expect(remote.held.get('memory:m1')).toEqual({ id: 'memory:m1', document: 'mine', metadata: { tenant_id: 'maple' } });
  } finally { remote.stop(); }
});
