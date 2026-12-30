/** #3388: metadata values that are not a string, number or boolean are not stored, and one warning names their keys. */
import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { openSdkTestDb } from '../_db.ts';
import { stampedStore } from '../_stamped-store.ts';
import { createHostVector, setHostVectorBackend } from '@/plugins/sdk/vector.ts';

let env: Awaited<ReturnType<typeof openSdkTestDb>>;
beforeAll(async () => { env = await openSdkTestDb(); });
afterAll(() => { setHostVectorBackend(null); env.close(); });

test('one warning per call lists the dropped keys; a call with plain values warns nothing', async () => {
  stampedStore({});
  const warn = spyOn(console, 'warn').mockImplementation(() => {});
  try {
    const store = await createHostVector('p', true).connect();
    await store.addDocuments([{ id: 'memory:plain', document: 'text', metadata: { kind: 'memory', rank: 1 } }]);
    expect(warn).toHaveBeenCalledTimes(0);
    await store.addDocuments([
      { id: 'memory:a', document: 'text', metadata: { kind: 'memory', tags: ['x'], nested: { a: 1 } } as never },
      { id: 'memory:b', document: 'text', metadata: { tags: ['y'], nothing: null } as never },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]?.[0]);
    expect(line).toContain('p:');
    for (const key of ['tags', 'nested', 'nothing']) expect(line).toContain(key);
    expect(line).not.toContain('kind');
  } finally { warn.mockRestore(); }
});
