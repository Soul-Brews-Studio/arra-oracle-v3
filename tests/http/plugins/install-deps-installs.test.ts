/** POST /api/plugins/install installs what the plugin depends on first, from the plugin indexes, and says what it added (#3162). */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { readPluginState } from '@/catalog/state.ts';
import { installFixture } from './install-deps-fixture.ts';

const fx = installFixture(
  [
    { name: 'lib-core' },
    { name: 'lib-mid', manifest: { depends: ['lib-core'] } },
    { name: 'app-top', manifest: { depends: ['lib-mid', { 'lib-core': '>=26.12.8' }, 'viz-data'] } },
  ],
  [{ name: 'lib-core' }, { name: 'lib-mid', depends: ['lib-core'] }, { name: 'app-top', depends: ['lib-mid', 'viz-data'] }],
);
beforeEach(fx.reset);
afterAll(fx.cleanup);

test('missing dependencies are installed first, in dependency order, and listed under added; a built-in one is not cloned', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/app-top' });
  expect(res.status).toBe(200);
  expect(res.json).toMatchObject({ ok: true, name: 'app-top', version: '26.12.8-alpha.1500', enabled: false, reloaded: true, off: [] });
  expect(res.json.added.map((p: { name: string }) => p.name)).toEqual(['lib-core', 'lib-mid']);
  expect(res.json.added[0]).toMatchObject({ name: 'lib-core', version: '26.12.8-alpha.1500', enabled: false, source: 'acme/lib-core' });
  expect(res.json.next).toContain('and what it needs: lib-core, lib-mid');
  expect(fx.installed()).toEqual(['app-top', 'lib-core', 'lib-mid']);
  expect(fx.leftovers()).toEqual([]);
  expect(fx.reloads()).toBe(1);
  expect(readPluginState()).toEqual({ 'lib-core': { enabled: false }, 'lib-mid': { enabled: false }, 'app-top': { enabled: false } });
});

test('enable: true turns on the plugin and what it brought', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/app-top', enable: true });
  expect(res.json.enabled).toBe(true);
  expect(res.json.added.every((p: { enabled: boolean }) => p.enabled)).toBe(true);
  expect(Object.values(readPluginState()).every((s) => s.enabled === true)).toBe(true);
  expect(res.json.next).toBeUndefined();
});

test('a dependency that is already installed is not cloned again; only the rest is added', async () => {
  expect((await fx.post('/api/plugins/install', { source: 'acme/lib-core' })).json.added).toEqual([]);
  const res = await fx.post('/api/plugins/install', { source: 'acme/app-top' });
  expect(res.json.added.map((p: { name: string }) => p.name)).toEqual(['lib-mid']);
  expect(res.json.off).toEqual(['lib-core']); // installed but off: said, not turned on behind anyone's back
  expect(res.json.warning).toBe('lib-core is installed but off: app-top stays degraded until it is turned on');
});

test('a plugin with no depends installs exactly as before: added is empty', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/lib-core' });
  expect(res.json).toMatchObject({ ok: true, name: 'lib-core', added: [], off: [] });
});
