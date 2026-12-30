/** #3388: stored metadata that is not an object, or a stamp that is not a non-blank string, is "cannot say", never "unstamped":
 *  a rowless id under it is refused for every space on a server with another space. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });
const add = (tenant: string | undefined, id: string) => runWithTenant(tenant, async () => (await createHostVector('p', true).connect()).addDocuments([{ id, document: 'x', metadata: {} }]));

const cases: Array<[string, unknown]> = [['null', null], ['a string', '{"tenant_id":"cedar"}'], ['an array', [{ tenant_id: 'cedar' }]], ['a numeric stamp', { tenant_id: 7 }], ['a blank stamp', { tenant_id: '  ' }]];
for (const readsById of [true, false]) for (const [name, metadata] of cases) {
  test(`${readsById ? 'read by id' : 'read whole'}: metadata that is ${name} is nobody's to overwrite`, async () => {
    const held = stampedStore({ 'memory:t': metadata as never, 'maple-1': metadata as never }, { readsById, exports: !readsById });
    await expect(add(undefined, 'memory:t')).rejects.toThrow(/cannot say whose/);
    await expect(add('maple', 'memory:t')).rejects.toThrow(/cannot say whose/);
    expect(held.get('memory:t')?.document).toBe('seed memory:t');
    await add('maple', 'maple-1'); // the vector of its own document row: the row decides
    expect(held.get('maple-1')?.metadata).toEqual({ tenant_id: 'maple' });
  });
}
