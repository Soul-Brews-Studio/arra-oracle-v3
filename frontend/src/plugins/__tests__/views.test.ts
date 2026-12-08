/**
 * Memory views: a `?view=<id>` belongs to the plugin whose page chain sits on `/map?view=<id>` (views, time-travel,
 * brain-view: no Studio build names one), the first view that is on opens when `/map` names none, and a plugin that
 * brings several views (`views`) switches each with `<id>Enabled`.
 */
import { expect, test } from 'bun:test';
import type { CatalogPlugin } from '../catalog';
import { firstView, pluginView, viewOff, viewTitle } from '../views';

interface Spec { name: string; views: Array<{ id: string; label: string; order?: number }>; enabled?: boolean; off?: string[] }
const plugin = ({ name, views, enabled = true, off = [] }: Spec) => ({
  name, enabled,
  menu: views.map((v) => ({ section: 'memory', label: v.label, path: v.id === 'map' ? '/map' : `/map?view=${v.id}`, ...(v.order ? { order: v.order } : {}) })),
  config: Object.fromEntries(views.map((v) => [`${v.id}Enabled`, { type: 'boolean', default: true, value: !off.includes(v.id) }])),
  pageChains: views.map((v) => ({ path: `/map?view=${v.id}`, modules: [{ plugin: name, url: `/api/plugins/${name}/ui/${v.id}.mjs` }] })),
}) as unknown as CatalogPlugin;

const catalogOf = (...specs: Spec[]) => new Map(specs.map((s) => [s.name, plugin(s)]));
const VIEWS: Spec = { name: 'views', views: [{ id: 'map', label: 'Map', order: 10 }, { id: 'planets', label: 'Planets', order: 20 }, { id: 'map3d', label: 'Map 3D', order: 30 }, { id: 'graph3d', label: 'Graph 3D', order: 40 }] };
const TIME: Spec = { name: 'time-travel', views: [{ id: 'time', label: 'Time' }] };
const BRAIN: Spec = { name: 'brain-view', views: [{ id: 'brain', label: 'Brain' }], enabled: false };

test('the view is the plugin whose page chain is on /map?view=<id>, with that chain', () => {
  const found = pluginView(catalogOf(VIEWS, BRAIN), 'brain');
  expect(found?.plugin.name).toBe('brain-view');
  expect(found?.modules).toEqual([{ plugin: 'brain-view', url: '/api/plugins/brain-view/ui/brain.mjs' }]);
  expect(pluginView(catalogOf(VIEWS), 'planets')?.plugin.name).toBe('views');
});

test('a plugin that is off is still found, so Memory can say why instead of falling back to another view', () => {
  expect(pluginView(catalogOf(BRAIN), 'brain')?.plugin.enabled).toBe(false);
});

test('no catalog yet, no id, or no plugin on that path: nothing', () => {
  const catalog = catalogOf(VIEWS, BRAIN);
  expect(pluginView(null, 'brain')).toBeUndefined();
  expect(pluginView(catalog, null)).toBeUndefined();
  expect(pluginView(catalog, 'nope')).toBeUndefined();
  expect(pluginView(catalog, 'brain&x=1')).toBeUndefined();
});

test('a view is off when its plugin is off or its own switch is false; true and absent are on', () => {
  const catalog = catalogOf({ ...VIEWS, off: ['map3d'] }, BRAIN);
  const views = catalog.get('views')!;
  expect(viewOff(views, 'map3d')).toBe(true);
  expect(viewOff(views, 'planets')).toBe(false);
  expect(viewOff(views, 'nothing-declared')).toBe(false);
  expect(viewOff(catalog.get('brain-view')!, 'brain')).toBe(true);
});

test('the title row is the menu entry of that view, not the first entry of the plugin', () => {
  const views = catalogOf(VIEWS).get('views')!;
  expect(viewTitle(views, 'map')).toBe('Map');
  expect(viewTitle(views, 'planets')).toBe('Planets');
  expect(viewTitle(views, 'map3d')).toBe('Map 3D');
  expect(viewTitle(views, 'graph3d')).toBe('Graph 3D');
  expect(viewTitle(catalogOf(TIME).get('time-travel')!, 'time')).toBe('Time');
  expect(viewTitle({ name: 'bare', menu: [] } as unknown as CatalogPlugin, 'x')).toBe('bare');
});

test('no ?view=: no catalog yet, or no view installed, is nothing (Memory shows the "no view installed" card)', () => {
  expect(firstView(null)).toBeUndefined();
  expect(firstView(catalogOf())).toBeUndefined();
  expect(firstView(catalogOf({ name: 'other', views: [] }))).toBeUndefined();
});

test('no ?view=: only time-travel installed, Time opens; with views too, Map (menu order) opens first', () => {
  expect(firstView(catalogOf(TIME))).toBe('time');
  expect(firstView(catalogOf(TIME, VIEWS))).toBe('map');
});

test('no ?view=: views whose Map is off opens Planets, and the header order wins when the user put Time first', () => {
  expect(firstView(catalogOf({ ...VIEWS, off: ['map'] }, TIME))).toBe('planets');
  const tabs = ['/map?view=time', '/map?view=brain', '/map?view=planets'];
  expect(firstView(catalogOf({ ...VIEWS, off: ['map'] }, TIME), tabs)).toBe('time');
  // the live header: Map hidden (no /map tab), Time first: Map stays on but comes after every tab the header has
  expect(firstView(catalogOf(VIEWS, TIME), tabs)).toBe('time');
});

test('no ?view=: a plugin that is off, and a view that is off, never open by themselves', () => {
  expect(firstView(catalogOf(BRAIN))).toBeUndefined();
  expect(firstView(catalogOf({ ...VIEWS, off: ['map', 'planets', 'map3d', 'graph3d'] }))).toBeUndefined();
  expect(firstView(catalogOf({ ...VIEWS, enabled: false }, TIME))).toBe('time');
});
