/** An install that cannot have its dependencies is refused whole: nothing half installed, nothing left in the install dir (#3162). */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { readPluginState } from '@/catalog/state.ts';
import { installFixture } from './install-deps-fixture.ts';

const fx = installFixture(
  [
    { name: 'lib-core' },
    { name: 'lib-old', manifest: { version: '26.12.8-alpha.1500' } },
    { name: 'needs-ghost', manifest: { depends: ['ghost-plugin'] } },
    { name: 'mid-ghost', manifest: { depends: ['needs-ghost'] } },
    { name: 'top-ghost', manifest: { depends: ['lib-core', 'mid-ghost'] } },
    { name: 'cyc-a', manifest: { depends: ['cyc-b'] } },
    { name: 'cyc-b', manifest: { depends: ['cyc-a'] } },
    { name: 'self-ref', manifest: { depends: ['self-ref'] } },
    { name: 'too-new', manifest: { depends: { 'lib-old': '>=26.12.9' } } },
    { name: 'wants-future-core', manifest: { depends: { 'viz-data': '>=99.1.1' } } },
    { name: 'wants-old-installed', manifest: { depends: { 'lib-core': '>=26.12.9' } } },
    { name: 'misnamed-dep', manifest: { name: 'other-name' } },
    { name: 'wants-misnamed', manifest: { depends: ['misnamed-dep'] } },
  ],
  [
    { name: 'lib-core' }, { name: 'lib-old' }, { name: 'mid-ghost', depends: ['needs-ghost'] }, { name: 'needs-ghost', depends: ['ghost-plugin'] },
    { name: 'cyc-a', depends: ['cyc-b'] }, { name: 'cyc-b', depends: ['cyc-a'] }, { name: 'misnamed-dep' },
  ],
);
beforeEach(fx.reset);
afterAll(fx.cleanup);

const nothingInstalled = () => {
  expect(fx.installed()).toEqual([]);
  expect(fx.leftovers()).toEqual([]);
  expect(readPluginState()).toEqual({});
  expect(fx.reloads()).toBe(0);
};

test('a dependency that no index lists: refused (404), and what was cloned on the way is set aside', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/needs-ghost' });
  expect(res.status).toBe(404);
  expect(res.json.error).toBe('needs-ghost needs ghost-plugin, which is not installed and no plugin index lists it');
  nothingInstalled();
});

test('a failure deep in the chain installs none of the plugins before it', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/top-ghost' });
  expect(res.status).toBe(404);
  expect(res.json.error).toContain('ghost-plugin');
  nothingInstalled();
});

test('a cycle between two plugins is refused with the loop named', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/cyc-a' });
  expect(res.status).toBe(409);
  expect(res.json.error).toBe('dependency cycle: cyc-a -> cyc-b -> cyc-a');
  nothingInstalled();
});

test('a plugin that depends on itself is a cycle', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/self-ref' });
  expect(res.status).toBe(409);
  expect(res.json.error).toBe('dependency cycle: self-ref -> self-ref');
  nothingInstalled();
});

test('the index offers a version outside the range: refused', async () => {
  fx.index.set({ version: 1, plugins: [{ name: 'lib-old', repo: 'acme/lib-old', provides: ['api'], description: 'old' }] });
  const res = await fx.post('/api/plugins/install', { source: 'acme/too-new' });
  expect(res.status).toBe(409);
  expect(res.json.error).toBe('too-new needs lib-old >=26.12.9, but the index offers 26.12.8-alpha.1500');
  nothingInstalled();
});

test('an installed dependency outside the range: refused, with how to update it', async () => {
  expect((await fx.post('/api/plugins/install', { source: 'acme/lib-core' })).status).toBe(200);
  const res = await fx.post('/api/plugins/install', { source: 'acme/wants-old-installed' });
  expect(res.status).toBe(409);
  expect(res.json.error).toBe('wants-old-installed needs lib-core >=26.12.9, but lib-core 26.12.8-alpha.1500 is installed (update it with maw plugin update lib-core)');
  expect(fx.installed()).toEqual(['lib-core']);
});

test('a built-in outside the range (needs a newer arra): refused', async () => {
  const res = await fx.post('/api/plugins/install', { source: 'acme/wants-future-core' });
  expect(res.status).toBe(409);
  expect(res.json.error).toContain('wants-future-core needs viz-data >=99.1.1, but viz-data');
  expect(res.json.error).toContain('is built in');
  nothingInstalled();
});

test('the repo behind an index entry is a plugin of another name: refused', async () => {
  fx.index.set({ version: 1, plugins: [{ name: 'misnamed-dep', repo: 'acme/misnamed-dep', provides: ['api'], description: 'x' }] });
  const res = await fx.post('/api/plugins/install', { source: 'acme/wants-misnamed' });
  expect(res.status).toBe(409);
  expect(res.json.error).toBe('wants-misnamed needs "misnamed-dep", but its repo\'s plugin.json is named "other-name"');
  nothingInstalled();
});
