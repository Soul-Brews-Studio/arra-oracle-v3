// A plugin's server process belongs to every space. The first request may be what starts it; the start is not that request's work.
import { afterAll, expect, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { startUnifiedPluginServers } from '@/plugins/unified-server.ts';
import { enablePluginServers } from '@tests/helpers/plugin-servers.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

const undo = enablePluginServers(), real = globalThis.fetch;
afterAll(() => { undo(); globalThis.fetch = real; });

test('the health check of a start inside a space runs in none', async () => {
  const asked: string[] = [];
  globalThis.fetch = Object.assign(async () => { asked.push(currentTenantId() ?? 'none'); return new Response('ok'); }, { preconnect: real.preconnect }) as typeof fetch;
  const servers = await runWithTenant('cedar', () => startUnifiedPluginServers([{ plugin: 'sleeper', dir: tempDir('arra-server-space-'), routePrefix: '/x', command: 'sleep', args: ['30'] } as never], () => {}));
  globalThis.fetch = real;
  await servers.stop();
  expect(servers.started).toBe(1);
  expect(asked).toEqual(['none']);
});
