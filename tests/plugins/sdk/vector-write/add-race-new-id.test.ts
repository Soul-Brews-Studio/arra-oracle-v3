/** #3388: two spaces that write one new rowless id at the same moment: one wins, the other is refused. Never both. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { seedSpaces, stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';
import { runWithTenant } from '@/middleware/tenant.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); seedSpaces(env.dbMod); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

const add = (tenant: string | undefined, id: string) => runWithTenant(tenant, async () =>
  (await createHostVector('p', true).connect()).addDocuments([{ id, document: `${tenant ?? 'default'} text`, metadata: {} }]));

test('cedar and maple interleave on one new id: exactly one write lands and it stays the winner\'s', async () => {
  const held = stampedStore({}, { slowMs: 5 });
  const [cedar, maple] = await Promise.allSettled([add('cedar', 'memory:new'), add('maple', 'memory:new')]);
  expect([cedar.status, maple.status]).toEqual(['fulfilled', 'rejected']);
  expect((maple as PromiseRejectedResult).reason.message).toMatch(/another space/);
  expect(held.get('memory:new')).toMatchObject({ document: 'cedar text', metadata: { tenant_id: 'cedar' } });
});

test('the default space and a named space interleave the same way', async () => {
  const held = stampedStore({}, { slowMs: 5 });
  const [maple, host] = await Promise.allSettled([add('maple', 'memory:other'), add(undefined, 'memory:other')]);
  expect([maple.status, host.status]).toEqual(['fulfilled', 'rejected']);
  expect(held.get('memory:other')?.metadata.tenant_id).toBe('maple');
});

test('one space writing one id twice at once is not refused: both calls are its own', async () => {
  const held = stampedStore({}, { slowMs: 5 });
  expect((await Promise.allSettled([add('cedar', 'memory:twice'), add('cedar', 'memory:twice')])).map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
  expect(held.size).toBe(1);
});
