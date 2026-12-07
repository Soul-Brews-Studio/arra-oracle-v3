/**
 * pluginView: a Memory `?view=<id>` that no Studio build names belongs to the plugin whose page chain sits on
 * `/map?view=<id>` (brain-view: /map?view=brain). Built-in ids never reach it (Memory.tsx checks its own list first).
 */
import { expect, test } from 'bun:test';
import type { CatalogPlugin } from '../catalog';
import { pluginView } from '../views';

const plugin = (name: string, paths: string[], enabled = true) => ({
  name, enabled,
  pageChains: paths.map((path) => ({ path, modules: [{ plugin: name, url: `/api/plugins/${name}/ui/${name}.mjs` }] })),
}) as unknown as CatalogPlugin;

const catalog = new Map([
  ['map3d', plugin('map3d', ['/map?view=map3d'])],
  ['brain-view', plugin('brain-view', ['/map?view=brain'], false)],
]);

test('the view is the plugin whose page chain is on /map?view=<id>, with that chain', () => {
  const found = pluginView(catalog, 'brain');
  expect(found?.plugin.name).toBe('brain-view');
  expect(found?.modules).toEqual([{ plugin: 'brain-view', url: '/api/plugins/brain-view/ui/brain-view.mjs' }]);
});

test('a plugin that is off is still found, so Memory can say why instead of falling back to Map', () => {
  expect(pluginView(catalog, 'brain')?.plugin.enabled).toBe(false);
});

test('no catalog yet, no id, or no plugin on that path: nothing', () => {
  expect(pluginView(null, 'brain')).toBeUndefined();
  expect(pluginView(catalog, null)).toBeUndefined();
  expect(pluginView(catalog, 'nope')).toBeUndefined();
  expect(pluginView(catalog, 'brain&x=1')).toBeUndefined();
});
