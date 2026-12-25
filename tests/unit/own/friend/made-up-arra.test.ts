/** A made-up arra searches as the person's own does, and shares no place with it: its vectors would otherwise land among theirs. */
import { expect, test } from 'bun:test';
import { withoutPlaces } from '@/own/friend/made-up-arra.ts';

test('the settings of the search are copied without any place where vectors lie', () => {
  const embedder = { backend: 'ollama', model: 'embeddinggemma', url: 'http://127.0.0.1:11434' };
  const collection = { collection: 'oracle_knowledge_gemma', model: 'embeddinggemma', adapter: 'lancedb', primary: true, embedder };
  const own = { enabled: true, dataPath: '/home/me/vectors', collections: { gemma: { ...collection, dataPath: '/home/me/arra/.arra/lancedb' } } };
  expect(JSON.parse(withoutPlaces(JSON.stringify(own)))).toEqual({ enabled: true, collections: { gemma: collection } });
});
