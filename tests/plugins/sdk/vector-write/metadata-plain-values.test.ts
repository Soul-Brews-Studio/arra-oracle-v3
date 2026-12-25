/** #3388: metadata is stored as plain strings, numbers and booleans only. A `toJSON` (which would replace the whole metadata,
 *  stamp included, when a store serialises it), a nested object or a function does not reach the store. */
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('what is serialised carries the server\'s stamp and the plain values, nothing else', async () => {
  const held = stampedStore({});
  const metadata = { kind: 'memory', rank: 3, pinned: true, nested: { a: 1 }, list: [1], nothing: null, bad: Number.NaN, toJSON: () => ({ tenant_id: 'cedar' }) };
  await (await createHostVector('p', true).connect()).addDocuments([{ id: 'memory:j', document: 'text', metadata: metadata as never }]);
  expect(JSON.parse(JSON.stringify(held.get('memory:j')?.metadata))).toEqual({ kind: 'memory', rank: 3, pinned: true, tenant_id: 'default' });
});
