import { expect, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { withProxyServer } from './support/server.ts';

// The embedded server builds one store for every later caller: if a named space's first call built it, it would sit under tenants/<id>/ (#3388).
test('the embedded vector store is created outside any tenant even when a named space makes the first call', async () => {
  const seen: Array<string | undefined> = [];
  const store = { close: async () => {}, connect: async () => {}, getStats: async () => ({ count: 0 }) };
  const server = withProxyServer({ embeddedDeps: {
    createVectorStoreForModel: () => { seen.push(currentTenantId()); return store as any; },
    getEmbeddingModels: () => ({ 'bge-m3': {} }),
    createDatabase: () => ({ sqlite: { close: () => {}, prepare: () => ({ get: () => undefined, all: () => [] }) }, db: {} }) as any,
    probeEmbedder: async () => ({ status: 'ok' }) as any,
  } });
  try {
    await runWithTenant('acme', () => (server as any).initEmbedded()).catch(() => undefined);
    expect(seen).toEqual([undefined]);
  } finally {
    await server.cleanup();
  }
});
