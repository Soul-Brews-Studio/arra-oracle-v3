/** The catalog's side of `depends` (#3162): a dependency in the wrong version keeps a plugin off, and each plugin lists who needs it. */
import { expect, test } from 'bun:test';
import { CORE_VERSION } from '@/plugins/core-version.ts';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { neededBy } from '@/catalog/dependents.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import type { PluginDef } from '@/catalog/types.ts';

const def = (name: string, more: Partial<PluginDef> = {}): PluginDef => ({ name, what: name, tier: 'extra', ...more });
const installed = (d: PluginDef, version: string) => ({ def: d, version, manifestEnabled: true, surfaces: [] });
const resolved = (input: Parameters<typeof resolveCatalog>[0]) => new Map(resolveCatalog(input).map((p) => [p.name, p]));

test('a dependency whose version is outside the range keeps the dependent off, and says which', () => {
  const list = resolved({ builtin: [], installed: [installed(def('lib'), '26.12.8-alpha.1437'), installed(def('app', { depends: ['lib'], dependRanges: { lib: '>=26.12.9' } }), '1.0.0')] });
  expect(list.get('lib')).toMatchObject({ enabled: true });
  expect(list.get('app')).toMatchObject({ enabled: false, why: 'needs lib >=26.12.9, which is 26.12.8-alpha.1437' });
});

test('in range: on', () => {
  const list = resolved({ builtin: [], installed: [installed(def('lib'), '26.12.9-alpha.100'), installed(def('app', { depends: ['lib'], dependRanges: { lib: '>=26.12.8' } }), '1.0.0')] });
  expect(list.get('app')?.enabled).toBe(true);
});

test('a built-in is at the core version: a range on it is checked against package.json', () => {
  const list = resolved({ builtin: BUILTIN_PLUGINS, installed: [
    installed(def('fine', { depends: ['viz-data'], dependRanges: { 'viz-data': '>=26.1.1' } }), '1.0.0'),
    installed(def('future', { depends: ['viz-data'], dependRanges: { 'viz-data': '>=99.1.1' } }), '1.0.0'),
  ] });
  expect(list.get('fine')?.enabled).toBe(true);
  expect(list.get('future')).toMatchObject({ enabled: false, why: `needs viz-data >=99.1.1, which is ${CORE_VERSION}` });
});

test('each plugin lists the plugins that depend on it, on or off', () => {
  const list = resolved({ builtin: [def('base'), def('a', { depends: ['base'] }), def('b', { depends: ['base'] }), def('c')], saved: { b: { enabled: false } } });
  expect(list.get('base')?.dependents).toEqual(['a', 'b']);
  expect(list.get('a')?.dependents).toEqual([]);
});

test('neededBy names the plugins that are on and depend on it, unless force', () => {
  const view = [{ name: 'base', enabled: true }, { name: 'a', depends: ['base'], enabled: true }, { name: 'b', depends: ['base'], enabled: false }, { name: 'c', depends: ['a'], enabled: true }];
  expect(neededBy('base', view, 'turning it off', undefined)).toEqual({
    ok: false, status: 409, dependents: ['a'], error: 'base is needed by a: turning it off would degrade it (send force: true to do it anyway)',
  });
  expect(neededBy('base', view, 'turning it off', true)).toBeNull();
  expect(neededBy('base', view, 'turning it off', 'yes')).not.toBeNull(); // only the boolean true forces
  expect(neededBy('c', view, 'turning it off', undefined)).toBeNull();
  expect(neededBy('a', view, 'uninstalling it', undefined)?.dependents).toEqual(['c']);
});
