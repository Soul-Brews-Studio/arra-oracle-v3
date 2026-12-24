/** #3388: a document row under an id does not hand over a vector that is already stored under that id with another space's
 *  stamp. Where the store reads the stamp back, the write and the delete are refused. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('maple has a row for the id, the stored vector says cedar: refused; an unstamped or own-stamped vector of its row is written', async () => {
  const held = stampedStore({ 'maple-1': { tenant_id: 'cedar' }, 'maple-1__chunk_0': {}, 'maple-1__chunk_1': { tenant_id: 'maple' } });
  const maple = <T>(fn: (store: Awaited<ReturnType<ReturnType<typeof createHostVector>['connect']>>) => Promise<T>) => runWithTenant('maple', async () => fn(await createHostVector('p', true).connect()));
  await expect(maple((s) => s.addDocuments([{ id: 'maple-1', document: 'mine', metadata: {} }]))).rejects.toThrow(/another space/);
  await expect(maple((s) => s.deleteDocuments(['maple-1']))).rejects.toThrow(/another space/);
  await maple((s) => s.addDocuments([{ id: 'maple-1__chunk_0', document: 'mine', metadata: {} }, { id: 'maple-1__chunk_1', document: 'mine', metadata: {} }]));
  expect([held.get('maple-1')?.document, held.get('maple-1__chunk_0')?.document, held.get('maple-1__chunk_1')?.document]).toEqual(['seed maple-1', 'mine', 'mine']);
});
