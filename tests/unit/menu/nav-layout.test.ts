/**
 * layoutFromInput: a menu as people, agents and the Menu editor send it -> the layout that is saved. Tabs match by
 * id, else by path; an unknown path is a custom tab. The menu sent is the menu shown: a tab of a plugin that is on and
 * not sent is hidden. A tab sent twice, or a menu that would show nothing, is refused.
 */
import { expect, test } from 'bun:test';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { navEntries } from '@/catalog/nav-build.ts';
import { resolveCatalog } from '@/catalog/resolve.ts';
import { asLayout, layoutFromInput } from '@/menu/nav-layout.ts';

// A built-in that hides its own tab, as feed and schedule did before they became plugins: no real built-in does now.
const HIDDEN_SAMPLE = { name: 'hidden-sample', what: 'A sample whose plugin hides its tab', tier: 'standard' as const, pages: [{ path: '/hidden-sample', react: 'Sample' }],
  menu: [{ section: 'workspace' as const, label: 'Hidden sample', path: '/hidden-sample', order: 90, hidden: true }] };
const entries = navEntries(resolveCatalog({ builtin: [...BUILTIN_PLUGINS, HIDDEN_SAMPLE], saved: { planets: { enabled: false } } }));
const layoutOf = (input: unknown) => {
  const out = layoutFromInput(input, entries);
  if ('error' in out) throw new Error(out.error);
  return out.layout;
};

test('tabs match by id, else by path; an unknown path is a custom tab; a label is kept only when it differs', () => {
  const layout = layoutOf([{ key: 'search', label: 'Find', tabs: [
    { id: 'search:/search', label: 'Search', path: '/search' },
    { label: 'Vector me', path: '/vector' },
    { label: 'Mine', path: '/mine', also: ['/mine/old'] },
  ] }]);
  expect(layout.sections).toEqual([{ key: 'search', label: 'Find', tabs: [
    { id: 'search:/search' },
    { id: 'search:/vector', label: 'Vector me' },
    { id: 'custom:/mine', label: 'Mine', path: '/mine', also: ['/mine/old'] },
  ] }]);
});

test('a tab of a plugin that is on and not sent is hidden; tabs hidden by their plugin, and tabs of off plugins, are not', () => {
  const layout = layoutOf([{ key: 'search', label: 'Search', tabs: [{ label: 'Search', path: '/search' }] }]);
  expect(layout.hidden).toContain('search:/vector');
  expect(layout.hidden).toContain('admin:/settings');
  expect(layout.hidden).not.toContain('hidden-sample:/hidden-sample');
  expect(layout.hidden).not.toContain('planets:/map?view=planets');
  expect(layout.hidden).not.toContain('search:/search');
});

test('hidden: true keeps a tab in the list but out of the header; an empty section is dropped', () => {
  const layout = layoutOf([
    { key: 'search', label: 'Search', tabs: [{ id: 'search:/search', label: 'Search', path: '/search' }, { id: 'search:/vector', label: 'Vector', path: '/vector', hidden: true }] },
    { key: 'spare', label: 'Spare', tabs: [] },
  ]);
  expect(layout.hidden).toContain('search:/vector');
  expect(layout.sections.map((s) => s.key)).toEqual(['search']);
  expect(layout.sections[0].tabs.map((t) => t.id)).toEqual(['search:/search', 'search:/vector']);
});

test('the same tab sent twice is refused, by id or by path', () => {
  const byId = layoutFromInput([{ key: 'a', label: 'A', tabs: [{ id: 'hub:/hub', label: 'Hub', path: '/hub' }, { id: 'hub:/hub', label: 'Hub', path: '/hub' }] }], entries);
  expect(byId).toEqual({ error: 'sections[0].tabs[1]: /hub is in the menu twice' });
  const custom = layoutFromInput([{ key: 'a', label: 'A', tabs: [{ label: 'X', path: '/x' }, { label: 'X again', path: '/x' }] }], entries);
  expect(custom).toEqual({ error: 'sections[0].tabs[1]: /x is in the menu twice' });
});

test('a menu that would show nothing is refused; the checks are validateNav\'s', () => {
  const nothing = layoutFromInput([{ key: 'a', label: 'A', tabs: [{ label: 'Planets', path: '/map?view=planets' }] }], entries);
  expect(nothing).toEqual({ error: 'the menu must keep at least one tab in the header' });
  expect(layoutFromInput([], entries)).toEqual({ error: 'sections must be a non-empty array' });
  expect(layoutFromInput('menu', entries)).toEqual({ error: 'sections must be a non-empty array' });
  const bad = layoutFromInput([{ key: 'Bad Key', label: 'X', tabs: [{ label: 'X', path: '/x' }] }], entries);
  expect('error' in bad && bad.error).toContain('sections[0].key');
});

test('asLayout reads a saved { v: 2 } layout and nothing else', () => {
  expect(asLayout({ v: 2, sections: [{ key: 'a', label: 'A', tabs: [{ id: 'hub:/hub' }] }], hidden: ['search:/vector'] }))
    .toEqual({ sections: [{ key: 'a', label: 'A', tabs: [{ id: 'hub:/hub' }] }], hidden: ['search:/vector'] });
  expect(asLayout({ v: 1, sections: [], hidden: [] })).toBeNull();
  expect(asLayout({ v: 2, sections: [{ key: 'a', label: 'A', tabs: [{ label: 'no id' }] }], hidden: [] })).toBeNull();
  expect(asLayout([{ key: 'a' }])).toBeNull();
});
