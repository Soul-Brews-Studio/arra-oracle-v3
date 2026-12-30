// A plugin's health answer is kept 5 s and shown to every caller: it must not be made in the space of the one who asked first.
import { afterEach, expect, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { createHostHealth, readPluginHealth, resetPluginHealth } from '@/plugins/sdk/health.ts';

afterEach(() => resetPluginHealth());

test('the function runs in no space, also when a request with a space asks', async () => {
  createHostHealth('counter').contribute(() => ({ about: currentTenantId() ?? 'none' }));
  await runWithTenant('cedar', () => readPluginHealth());
  expect(await readPluginHealth()).toEqual({ counter: { status: 'ok', about: 'none' } });
});
