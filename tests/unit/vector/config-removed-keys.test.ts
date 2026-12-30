/** A vector-server.json that still holds a retired engine's settings loads; the keys are dropped (#3461). */
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { loadVectorConfig } from '@/vector/config.ts';

test('removed keys are ignored, the rest of the collection stays', () => {
  const file = path.join(tempDir('vector-removed-keys-'), 'vector-server.json');
  fs.writeFileSync(file, JSON.stringify({
    version: '1.0',
    collections: { old: { collection: 'c', model: 'm', provider: 'ollama', adapter: 'qdrant', qdrantUrl: 'http://q', qdrantApiKey: 'k', cfAccountId: 'a', cfApiToken: 't', pythonVersion: '3.12' } },
  }));
  expect(loadVectorConfig(file)?.collections.old).toEqual({ collection: 'c', model: 'm', provider: 'ollama', adapter: 'qdrant' });
});

test('the retired store registry fields are ignored: collection service / endpoint and proxy storage services', () => {
  const file = path.join(tempDir('vector-removed-registry-'), 'vector-server.json');
  fs.writeFileSync(file, JSON.stringify({
    version: '2',
    storage: { default: 'lancedb', services: { lancedb: { type: 'builtin' }, far: { type: 'proxy', endpoint: 'http://q' } } },
    collections: { old: { collection: 'c', model: 'm', provider: 'ollama', adapter: 'lancedb', service: 'far', endpoint: 'http://q', embedder: { service: 'gpu' } } },
  }));
  const config = loadVectorConfig(file);
  expect(config?.collections.old).toEqual({ collection: 'c', model: 'm', provider: 'ollama', adapter: 'lancedb', embedder: { service: 'gpu' } }); // the embedder registry stays
  expect(config?.storage?.services).toEqual({ lancedb: { type: 'builtin' } });
});
