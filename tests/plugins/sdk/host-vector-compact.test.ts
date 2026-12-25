/** host.vector compact() (#3185, SDK 0.2.8): calls the store's own compact, timed; a store without one is skipped; needs the write grant. */
import { afterEach, describe, expect, test } from 'bun:test';
import { createHostVector, setHostVectorBackend, type HostVectorBackend } from '@/plugins/sdk/vector.ts';

const calls: string[] = [];
const embedder = { embed: async (texts: string[]) => texts.map(() => [0]) };
const models = () => ({ m: { collection: 'c', model: 'm' } });
const withCompact: HostVectorBackend = {
  models, embedder: () => embedder,
  store: async () => ({
    query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }),
    addDocuments: async () => {},
    compact: async () => { calls.push('compact'); await Bun.sleep(5); return { before: 4935, after: 1 }; },
  }),
};
const withoutCompact: HostVectorBackend = { ...withCompact, store: async () => ({ query: async () => ({ ids: [], documents: [], metadatas: [], distances: [] }), addDocuments: async () => {} }) };
afterEach(() => { setHostVectorBackend(null); calls.length = 0; });

describe('host.vector compact()', () => {
  test('calls the store compact and reports fragments before/after and the time it took', async () => {
    setHostVectorBackend(withCompact);
    const result = await (await createHostVector('p', true).connect()).compact();
    expect(calls).toEqual(['compact']);
    expect(result.before).toBe(4935);
    expect(result.after).toBe(1);
    expect(result.ms).toBeGreaterThanOrEqual(4);
    expect(result.skipped).toBeUndefined();
  });

  test('a store without compact is skipped, not an error', async () => {
    setHostVectorBackend(withoutCompact);
    expect(await (await createHostVector('p', true).connect()).compact()).toEqual({ ms: 0, skipped: true });
  });

  test('a plugin without host.write: ["vector"] is refused, and the store is not touched', async () => {
    setHostVectorBackend(withCompact);
    const store = await createHostVector('reader', false).connect();
    await expect(store.compact()).rejects.toThrow(/reader cannot write vectors/);
    expect(calls).toEqual([]);
  });
});
