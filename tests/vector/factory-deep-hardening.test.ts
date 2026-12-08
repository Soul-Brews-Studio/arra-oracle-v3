import { expect, test } from 'bun:test';
import { createVectorStore, createVectorStoreForModel } from '@/vector/factory.ts';
import { trackEnv } from './helpers.ts';
import { DEFAULT_SAFE_VECTOR_ENGINE } from '@/config/defaults.ts';

test('vector factory trims adapter type, collection, and proxy endpoint config', () => {
  const store = createVectorStore({
    type: ' proxy ' as never,
    collectionName: ' docs ',
    proxyEndpoint: ' http://vector.local/ ',
  }) as any;

  expect(store.name).toBe('proxy');
  expect(store.collectionName).toBe('docs');
  expect(store.endpoint).toBe('http://vector.local');
});

test('vector factory treats blank ORACLE_VECTOR_DB as unset', () => {
  trackEnv('ORACLE_VECTOR_DB', '   ');
  const store = createVectorStore({ dataPath: '/tmp/arra-vector-factory-hardening.db' });

  // blank env = unset = the one app default (src/config/defaults.ts), not a second default
  expect(store.name).toBe(DEFAULT_SAFE_VECTOR_ENGINE);
});

test('vector factory hands a moved engine (qdrant) the plugin to install, whatever its model-level config says', () => {
  expect(() => createVectorStoreForModel({
    collection: 'qdrant_docs',
    model: 'qdrant-model',
    adapter: 'qdrant',
    qdrantUrl: ' http://qdrant.local ',
    qdrantApiKey: ' secret ',
    embedder: { backend: 'none' },
  })).toThrow(/vector engine "qdrant" moved to plugin arra-vector-qdrant/);
});
