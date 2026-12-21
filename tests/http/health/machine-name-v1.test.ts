// /api/v1/health is the same route as /api/health (the version prefix is rewritten), so it carries the same machine block.
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { machineName } from '@/content-types/node.ts';
import { createApiVersionedFetch } from '@/middleware/api-version.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

test('GET /api/v1/health answers with machine.name too', async () => {
  const app = new Elysia().use(createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
    vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
    embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
    entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }),
    pluginStatuses: () => [],
  } as any));
  const fetcher = createApiVersionedFetch((request) => app.handle(request));
  const body = await (await fetcher(new Request('http://127.0.0.1/api/v1/health'))).json() as Record<string, any>;
  expect(body.machine.name).toBe(machineName());
});
