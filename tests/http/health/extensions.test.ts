// GET /api/health lists the extensions (on / off / failed and why), and each extension adds its own part:
// switching thai-nlp off takes entities.thaiNer and entities.thaiNlp out, the core parts stay.
import { expect, test } from 'bun:test';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';
import { BUILTIN_EXTENSIONS } from '@/extensions/index.ts';
import { createExtensionRegistry } from '@/extensions/registry.ts';

const health = async (env: Record<string, string>) => {
  const registry = createExtensionRegistry(BUILTIN_EXTENSIONS, env, { warn: () => {} });
  const app = createHealthRoutes({ extensions: () => registry,
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
    vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
    embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
    entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }) } as any);
  return (await app.handle(new Request('http://127.0.0.1/api/health'))).json() as Promise<Record<string, any>>;
};

test('defaults: every built-in is on, each adds its part next to the core one', async () => {
  const body = await health({});
  expect(body.extensions.items.map((e: any) => e.name)).toEqual(BUILTIN_EXTENSIONS.map((e) => e.name));
  expect(body.extensions.items.filter((e: any) => e.state !== 'on')).toEqual([]);   // no extension is opt-in any more (federation moved to a plugin, #3138)
  expect(body.extensions.items.map((e: any) => e.name)).not.toContain('federation');
  expect(Object.keys(body.entities)).toEqual(['coverage', 'backfillWorker', 'thaiNer', 'thaiNlp']);
  expect(Object.keys(body.memory)).toEqual(['fanoutReranking']); // the consolidation worker's status is the memory-tiers plugin's GET /api/memory/worker (#3149)
});

test('ORACLE_DISABLE_EXTENSION=thai-nlp: its part is gone, it is listed as off with the reason', async () => {
  const body = await health({ ORACLE_DISABLE_EXTENSION: 'thai-nlp' });
  expect(body.extensions.items.find((e: any) => e.name === 'thai-nlp')).toMatchObject({ state: 'off', why: 'ORACLE_DISABLE_EXTENSION' });
  expect(Object.keys(body.entities)).toEqual(['coverage', 'backfillWorker']);
});
