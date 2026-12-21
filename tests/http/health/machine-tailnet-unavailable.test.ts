// The tailnet name is read once at startup and cached. When tailscale is missing, logged out, slow or answers with
// rubbish, health still answers and says tailnet: null (never a guess, never an error).
import { expect, test } from 'bun:test';
import { machineInfo, readTailnetName, tailnetName } from '@/runtime/machine.ts';
import { createRoutes as createHealthRoutes } from '@/routes/health/routes.gen.ts';

test('every way the probe can fail gives null', async () => {
  expect(await readTailnetName(async () => { throw new Error('ENOENT: tailscale not installed'); })).toBeNull();
  expect(await readTailnetName(async () => null)).toBeNull();                       // non-zero exit or timeout
  expect(await readTailnetName(async () => 'not json')).toBeNull();
  expect(await readTailnetName(async () => '{}')).toBeNull();
  expect(await readTailnetName(async () => JSON.stringify({ Self: { DNSName: 42 } }))).toBeNull();
  expect(await readTailnetName(async () => JSON.stringify({ Self: { DNSName: '' } }))).toBeNull();
});

test('before any probe has answered, tailnet is null and machine.tailnet in health is null', async () => {
  expect(tailnetName()).toBeNull();
  expect(machineInfo().tailnet).toBeNull();
  const app = createHealthRoutes({
    vectorHealth: async () => ({ status: 'ok', engines: [], checked_at: 'x' }),
    vectorServerHealth: async () => ({ configured: false, status: 'ok' }),
    embedderRuntime: async () => ({ status: 'ok', provider: 'none' }),
    entityCoverage: () => ({ docsIndexed: 1, docsLinked: 1, ratio: 1 }),
    pluginStatuses: () => [],
  } as any);
  const body = await (await app.handle(new Request('http://127.0.0.1/api/health'))).json() as Record<string, any>;
  expect(body.machine.tailnet).toBeNull();
});
