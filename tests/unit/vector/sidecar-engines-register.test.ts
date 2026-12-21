/** #3160: the sidecar's loader takes a fake engine plugin from a plugin dir and the factory builds a store that talks to it. */
import { afterAll, afterEach, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerSidecarVectorEngines } from '@/vector/sidecar-engines.ts';
import { listVectorEngines, unregisterVectorEngine } from '@/vector/engine-registry.ts';
import { createVectorStore } from '@/vector/factory.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

const tmp = mkdtempSync(join(tmpdir(), 'arra-sidecar-engines-'));
const fake = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch(request) {
  const path = new URL(request.url).pathname;
  if (path === '/health') return Response.json({ status: 'ok' });
  if (path === '/vectors/stats') return Response.json({ count: 3, name: 'c' });
  return Response.json({}, { status: 404 });
} });
afterEach(() => { for (const engine of listVectorEngines()) unregisterVectorEngine(engine.name); });
afterAll(() => { fake.stop(true); rmSync(tmp, { recursive: true, force: true }); });

test('a fake engine plugin in a plugin dir becomes buildable by the factory once the sidecar loader ran, and not before', async () => {
  pluginDir(tmp, 'fake-engine', { vectorEngines: [{ name: 'e-sidecar', endpoint: `http://127.0.0.1:${fake.port}` }] });
  expect(() => createVectorStore({ type: 'e-sidecar', collectionName: 'c' })).toThrow();

  const result = await registerSidecarVectorEngines({ dirs: [tmp] });
  expect(result.registered).toEqual(['e-sidecar']);
  const store = createVectorStore({ type: 'e-sidecar', collectionName: 'c' });
  await store.connect();
  expect(await store.getStats()).toEqual({ count: 3 });
});
