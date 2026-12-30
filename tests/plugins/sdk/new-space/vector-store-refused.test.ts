// #3388: inside a request that may not create its space, host.vector.addDocuments throws before any write: no vector is
// stored under that space and the space gets no row. With no mark the same call stores.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';
import { withNewSpaceRefused } from '@/middleware/space-create-context.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

const rows = () => (env.dbMod.sqlite.prepare("SELECT COUNT(*) AS n FROM tenants WHERE id = 'ghost-co'").get() as { n: number }).n;
const add = async () => (await createHostVector('p', true).connect()).addDocuments([{ id: 'memory:g1', document: 'text', metadata: {} }]);

test('refused inside the mark: nothing stored, no row for the space', async () => {
  const held = stampedStore({});
  await expect(runWithTenant('ghost-co', () => withNewSpaceRefused('ghost-co', 'space "ghost-co" does not exist on this server', add)))
    .rejects.toThrow('host.vector.addDocuments is refused: space "ghost-co" does not exist');
  expect(held.get('memory:g1')).toBeUndefined();
  expect(rows()).toBe(0);
});

test('with no mark the same call stores under the space', async () => {
  const held = stampedStore({});
  await runWithTenant('ghost-co', add);
  expect(held.get('memory:g1')?.metadata).toMatchObject({ tenant_id: 'ghost-co' });
});
