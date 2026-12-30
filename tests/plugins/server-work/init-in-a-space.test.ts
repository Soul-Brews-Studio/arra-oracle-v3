// A request with a space selected can restart the plugins. What their init starts lives on, and must not keep that space.
import { afterAll, expect, test } from 'bun:test';
import { currentTenantId, runWithTenant } from '@/middleware/tenant.ts';
import { createHostEvents } from '@/plugins/sdk/events.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '../_fixtures.ts';
import { HOST, NOTE, seen, spacesOf, until } from './_kit.ts';

const dir = tempDir('arra-init-space-');
pluginDir(dir, 'starter', { host: HOST, lifecycle: { init: 'init', destroy: 'destroy' } }, `${NOTE}
let timer;
export function init({ host }) {
  note('init', host);
  timer = setInterval(() => note('timer', host), 5);
  host.events.on('teller:said', () => note('listener', host));
  return { ok: true };
}
export function destroy({ host }) { clearInterval(timer); note('destroy', host); return { ok: true }; }
`);
const runtime = await loadUnifiedPlugins({ dirs: [dir] });
afterAll(() => runtime.stop());

test('init, its timer and destroy run in no space, at the first start and after a reload in another space', async () => {
  await runWithTenant('cedar', () => runtime.init());
  await until(() => spacesOf('timer').length > 0);
  await runWithTenant('maple', () => runtime.reload());
  const before = spacesOf('timer').length;
  await until(() => spacesOf('timer').length > before);
  for (const what of ['init', 'timer', 'destroy']) expect([what, ...new Set(spacesOf(what))]).toEqual([what, 'none']);
  expect(spacesOf('init')).toHaveLength(2);
});

test('the request that switched goes on in its own space', async () => {
  expect(await runWithTenant('maple', async () => { await runtime.reload(); return currentTenantId(); })).toBe('maple');
});

test('a listener that init registered acts in the space of the event, whichever space it was registered in', async () => {
  seen().length = 0;
  await runWithTenant('birch', () => createHostEvents('teller').emit('said', {}));
  await createHostEvents('teller').emit('said', {});
  expect(spacesOf('listener')).toEqual(['birch', 'none']);
});
