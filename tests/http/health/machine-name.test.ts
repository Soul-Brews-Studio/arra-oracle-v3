// GET /api/health says which machine answers: machine.name is the short host name the indexer already writes to
// `machine` (machineName()), so Studio's chip and a note's `machine` column agree.
import { expect, test } from 'bun:test';
import { machineName } from '@/content-types/node.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

const options = {
  vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
  vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
  embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
  entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }),
  pluginStatuses: () => [],
};

test('machine.name equals machineName(): the short host name, not the FQDN', async () => {
  const res = await createHealthRoutes(options as any).handle(new Request('http://127.0.0.1/api/health'));
  const body = await res.json() as Record<string, any>;
  expect(body.machine.name).toBe(machineName());
  expect(body.machine.name.length).toBeGreaterThan(0);
  expect(body.machine.name).not.toContain('.');
});
