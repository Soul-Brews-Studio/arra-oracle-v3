// GET /api/health lists what plugins contributed with host.health.contribute (#3159) under plugins.<name>,
// and a plugin can neither slow the answer for long, fail it, nor change core's own status.
import { afterEach, expect, test } from 'bun:test';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';
import { createHostHealth, resetPluginHealth } from '@/plugins/sdk/health.ts';

afterEach(() => resetPluginHealth());

const health = async (extra: Record<string, unknown> = {}) => {
  const app = createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
    vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
    embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
    entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }),
    pluginStatuses: () => [{ name: 'memory-tiers', status: 'ok' }], ...extra,
  } as any);
  const res = await app.handle(new Request('http://127.0.0.1/api/health'));
  return { res, body: await res.json() as Record<string, any> };
};

test('a contribution shows under plugins.<name>, next to core count, status and items', async () => {
  createHostHealth('memory-tiers').contribute(() => ({ status: 'ok', worker: { running: true, lastRunAt: 5 } }));
  const { res, body } = await health();
  expect(res.status).toBe(200);
  expect(body.plugins['memory-tiers']).toEqual({ status: 'ok', worker: { running: true, lastRunAt: 5 } });
  expect(body.plugins).toMatchObject({ count: 1, status: 'ok', items: [{ name: 'memory-tiers', status: 'ok' }] });
});

test('no contributor: plugins keeps exactly its three core keys', async () => {
  expect(Object.keys((await health()).body.plugins)).toEqual(['count', 'status', 'items']);
});

test('a plugin that throws or hangs shows as unknown; health answers 200, quickly, and core status is untouched', async () => {
  createHostHealth('boom').contribute(() => { throw new Error('worker table missing'); });
  createHostHealth('hang').contribute(() => new Promise(() => {}));
  const baseline = (await health({ pluginHealth: async () => ({}) })).body;
  const started = performance.now();
  const { res, body } = await health();
  expect(performance.now() - started).toBeLessThan(1500);       // the 250 ms box, once, with room for a slow CI box
  expect(res.status).toBe(200);
  expect(body.plugins.boom).toEqual({ status: 'unknown', error: 'worker table missing' });
  expect(body.plugins.hang).toEqual({ status: 'unknown', error: 'no answer within 250 ms' });
  expect(body.status).toBe(baseline.status);
  expect(body.healthStatus).toBe(baseline.healthStatus);
  expect(body.plugins.status).toBe('ok');
  const again = performance.now();
  await health();
  expect(performance.now() - again).toBeLessThan(200);          // cached: no second box
});

test('a contribution called "status" cannot take over a core key: contribute refuses it, and an injected one is overridden', async () => {
  expect(() => createHostHealth('status').contribute(() => ({}))).toThrow();
  const { body } = await health({ pluginHealth: async () => ({ status: { status: 'down' }, count: 99, extra: { status: 'ok' } }) });
  expect(body.plugins).toMatchObject({ count: 1, status: 'ok', extra: { status: 'ok' } });
});

test('a reader that rejects (a bug in the registry) still leaves health at 200', async () => {
  const { res, body } = await health({ pluginHealth: async () => { throw new Error('registry broke'); } });
  expect(res.status).toBe(200);
  expect(Object.keys(body.plugins)).toEqual(['count', 'status', 'items']);
});
