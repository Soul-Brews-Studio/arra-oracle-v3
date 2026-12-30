/** #3388: `tenant_id` is the server's to say and it is the only tenant key stored: a plugin's `tenantId` or `tenant` is dropped,
 *  so no reader that looks at one of those finds the plugin's word. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const add = (tenant: string | undefined, id: string) => runWithTenant(tenant, async () =>
  (await createHostVector('p', true).connect()).addDocuments([{ id, document: 'text', metadata: { tenant_id: 'cedar', tenantId: 'cedar', tenant: 'cedar', kind: 'memory' } }]));

test('no header: stamped default, the two other keys gone; a named space the same with its own id', async () => {
  const held = stampedStore({});
  await add(undefined, 'memory:k');
  await add('maple', 'memory:m');
  expect(held.get('memory:k')?.metadata).toEqual({ kind: 'memory', tenant_id: 'default' });
  expect(held.get('memory:m')?.metadata).toEqual({ kind: 'memory', tenant_id: 'maple' });
});
