/**
 * buildNav: the header built from the plugins' menus with the Menu editor's layout on top. Two views of one result:
 * rows (every tab, with marks: edited, new, custom, off, hidden) for the editor, sections (what shows) for the header.
 */
import { expect, test } from 'bun:test';
import { DEFAULT_NAV } from '@/menu/studio-nav.ts';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { buildNav, type Layout, type NavRowSection } from '@/catalog/nav-build.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import type { PluginStateMap } from '@/catalog/types.ts';

// A built-in that hides its own tab, as feed and schedule did before they became plugins: no real built-in does now.
const HIDDEN_SAMPLE = { name: 'hidden-sample', what: 'A sample whose plugin hides its tab', tier: 'standard' as const, pages: [{ path: '/hidden-sample', react: 'Sample' }],
  menu: [{ section: 'workspace' as const, label: 'Hidden sample', path: '/hidden-sample', order: 90, hidden: true }] };
const catalog = (saved: PluginStateMap = {}) => resolveCatalog({ builtin: [...BUILTIN_PLUGINS, HIDDEN_SAMPLE], saved });
const row = (rows: NavRowSection[], id: string) =>
  rows.flatMap((s) => s.rows.map((r) => ({ ...r, section: s.key }))).find((r) => r.id === id);
const drawn = (sections: { tabs: { path: string }[] }[]) => sections.flatMap((s) => s.tabs.map((t) => t.path));

test('no layout: every tab where its plugin puts it; a hidden-by-default tab is listed, not drawn', () => {
  const { rows, sections } = buildNav(catalog(), null);
  expect(sections).toEqual(DEFAULT_NAV);
  expect(sections.map((s) => s.key)).toEqual(['overview', 'search', 'memory', 'history', 'hub', 'settings']); // workspace holds only the hidden sample now: listed in rows, not drawn
  expect(row(rows, 'hidden-sample:/hidden-sample')).toMatchObject({ section: 'workspace', hidden: true, marks: ['hidden'], plugin: 'hidden-sample', tier: 'standard' });
  expect(drawn(sections)).not.toContain('/hidden-sample');
  expect(row(rows, 'search:/search')).toMatchObject({ marks: [], also: ['/doc'], manifest: { label: 'Search', section: 'search' } });
});

test('a layout moves and renames: marked edited; a tab the layout never saw shows up, marked new', () => {
  const layout: Layout = { sections: [{ key: 'overview', label: 'Home', tabs: [{ id: 'dashboard:/', label: 'Start' }, { id: 'search:/vector' }] }], hidden: [] };
  const { rows, sections } = buildNav(catalog(), layout);
  expect(sections[0]).toMatchObject({ key: 'overview', label: 'Home' });
  expect(sections[0].tabs.slice(0, 3)).toEqual([{ label: 'Start', path: '/' }, { label: 'Vector', path: '/vector' }, { label: 'Activity', path: '/activity' }]);
  expect(row(rows, 'dashboard:/')).toMatchObject({ section: 'overview', label: 'Start', marks: ['edited'] });
  expect(row(rows, 'dashboard:/activity')).toMatchObject({ section: 'overview', marks: ['new'] });
  expect(row(rows, 'search:/vector')).toMatchObject({ section: 'overview', marks: ['edited'] });
  expect(row(rows, 'search:/search')).toMatchObject({ section: 'search', marks: ['new'] });
  expect(row(rows, 'hidden-sample:/hidden-sample')?.marks).toEqual(['hidden']); // hidden by its plugin: not new
});

test('a custom tab draws as saved; a hidden one stays listed; an off plugin keeps its rows, not its tabs', () => {
  const layout: Layout = {
    sections: [{ key: 'mine', label: 'Mine', tabs: [{ id: 'custom:/traces?type=principle', label: 'Principles', path: '/traces?type=principle' }, { id: 'pulse:/pulse' }] }],
    hidden: ['pulse:/pulse'],
  };
  const { rows, sections } = buildNav(catalog({ planets: { enabled: false } }), layout);
  expect(row(rows, 'custom:/traces?type=principle')).toMatchObject({ section: 'mine', plugin: null, tier: null, marks: ['custom'] });
  expect(row(rows, 'pulse:/pulse')).toMatchObject({ section: 'mine', hidden: true, marks: ['edited', 'hidden'] });
  expect(sections.find((s) => s.key === 'mine')?.tabs).toEqual([{ label: 'Principles', path: '/traces?type=principle' }]);
  expect(row(rows, 'planets:/map?view=planets')).toMatchObject({ on: false, marks: ['new', 'off'] });
  expect(drawn(sections)).not.toContain('/map?view=planets');
});

test('a section the layout does not have yet goes before Settings; an empty section is dropped', () => {
  const layout: Layout = { sections: [{ key: 'settings', label: 'Settings', tabs: [{ id: 'admin:/settings' }] }, { key: 'empty', label: 'Empty', tabs: [] }], hidden: [] };
  const { rows } = buildNav(catalog(), layout);
  expect(rows.map((s) => s.key).at(-1)).toBe('settings');
  expect(rows.some((s) => s.key === 'empty')).toBe(false);
  expect(rows.map((s) => s.key).slice(0, 5)).toEqual(['overview', 'search', 'memory', 'workspace', 'history']); // workspace holds only Schedule, hidden: listed in the editor, not drawn;
});

test('a saved tab whose plugin is gone, or a custom tab with a bad path, is dropped rather than drawn', () => {
  const layout: Layout = { sections: [{ key: 'x', label: 'X', tabs: [{ id: 'gone:/gone' }, { id: 'custom:bad', label: 'Bad', path: '//evil.example' }, { id: 'hub:/hub' }] }], hidden: [] };
  const { rows } = buildNav(catalog(), layout);
  expect(rows.find((s) => s.key === 'x')?.rows.map((r) => r.id)).toEqual(['hub:/hub']);
});

test('a tab that names no section goes beside the Plugins page, wherever the layout put that page (not into Hub)', () => {
  const arra = { name: 'arra', what: 'A plugin whose only page is its settings', tier: 'extra' as const, menu: [{ label: 'ARRA Oracle', path: '/plugins/arra' }] };
  const withArra = resolveCatalog({ builtin: [...BUILTIN_PLUGINS, arra] });
  expect(row(buildNav(withArra, null).rows, 'arra:/plugins/arra')).toMatchObject({ section: 'settings', marks: [] });
  const layout: Layout = { sections: [{ key: 'plugins', label: 'Plugins', tabs: [{ id: 'admin:/plugins' }] }], hidden: [] };
  const { rows, sections } = buildNav(withArra, layout);
  expect(row(rows, 'arra:/plugins/arra')).toMatchObject({ section: 'plugins', marks: ['new'], manifest: { section: 'plugins' } });
  expect(sections.find((s) => s.key === 'plugins')?.tabs.map((t) => t.label)).toEqual(['Plugins', 'ARRA Oracle']);
  // Hub's tray is the hub plugin's own tabs only; the page no longer draws a second row into it.
  expect(sections.find((s) => s.key === 'hub')?.tabs.map((t) => t.label))
    .toEqual(['Status', 'Topology', 'Nodes', 'History', 'Search', 'Graph', 'Ontology', 'Invite']);
});

// ask left core for the arra-ask plugin (#3136): the plugin keeps the name `ask`, so a layout saved with the tab `ask:/ask`
// keeps drawing it while the plugin is installed and drops it, without an error, while it is not.
const askDef = { name: 'ask', what: 'Ask', tier: 'standard' as const, pages: [{ path: '/ask', bundle: 'ask.page.mjs' }], menu: [{ section: 'search', label: 'Ask', path: '/ask', order: 20 }] };
const savedAsk: Layout = { sections: [{ key: 'search', label: 'Search', tabs: [{ id: 'search:/search' }, { id: 'ask:/ask' }] }], hidden: [] };

test('a saved ask tab draws when the ask plugin is installed', () => {
  const installed = [{ def: askDef, manifestEnabled: true, surfaces: ['api', 'mcp', 'menu', 'page'] }];
  const { sections } = buildNav(resolveCatalog({ builtin: BUILTIN_PLUGINS, installed, saved: {} }), savedAsk);
  expect(sections.find((s) => s.key === 'search')!.tabs.slice(0, 2).map((t) => t.path)).toEqual(['/search', '/ask']);
});

test('a saved ask tab is left out, not an error, when the plugin is not installed', () => {
  const { rows, sections } = buildNav(catalog(), savedAsk);
  expect(drawn(sections)).not.toContain('/ask');
  expect(row(rows, 'ask:/ask')).toBeUndefined();
  expect(drawn(sections)).toContain('/search');
});
