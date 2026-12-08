import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { vectorHealthRoutes } from './_clusters.ts';
import type { EmbedderHealthRow } from '@/vector/embedder-health.ts';

const rows: EmbedderHealthRow[] = [
  { name: 'embed:ane', plugin: 'ane', enabled: true, status: 'up', checkedAt: '2026-12-08T10:00:00.000Z' },
  { name: 'gpu', enabled: true, status: 'down', checkedAt: '2026-12-08T10:00:05.000Z' },
  { name: 'cold', enabled: true, status: 'unknown' },
  { name: 'off', enabled: false, status: 'unknown' },
];
const options = {
  proxy: null,
  detectProviders: async () => ({ providers: [] }),
  serviceRegistry: null,
  vectorHealth: async () => ({ status: 'ok' as const, checked_at: '2026-12-08T10:00:10.000Z', engines: [] }),
  embedders: () => rows,
};

test.each(['/api/vector/health', '/api/vector/status'])('GET %s lists the registered embedders with plugin, enabled and the cached reachability', async (path) => {
  const res = await new Elysia().use(vectorHealthRoutes(options)).handle(new Request(`http://local${path}`));
  expect(res.status).toBe(200);
  expect((await res.json()).embedders).toEqual(rows);
});

test('the list is there when the vector backend is down too (503), so the page can still show the services', async () => {
  const down = { ...options, vectorHealth: async () => ({ status: 'down' as const, checked_at: '2026-12-08T10:00:10.000Z', engines: [] }) };
  const res = await new Elysia().use(vectorHealthRoutes(down)).handle(new Request('http://local/api/vector/health'));
  expect(res.status).toBe(503);
  expect((await res.json()).embedders).toHaveLength(4);
});
