/** The generic plugin route: which catalog page a URL belongs to (frontend/src/plugins/pageMatch.ts). */
import { expect, test } from 'bun:test';
import type { CatalogPlugin, PageChain } from '../catalog';
import { pageKind } from '../catalog';
import { matchPath, resolvePluginPage } from '../pageMatch';

const chain = (path: string, kind: PageChain['kind'] = 'react'): PageChain => ({ path, kind, modules: [{ plugin: 'x', url: '/api/plugins/x/ui/x.mjs' }] });
const plugin = (name: string, ...chains: PageChain[]) => ({ name, enabled: true, pageChains: chains }) as unknown as CatalogPlugin;
const catalog = (...plugins: CatalogPlugin[]) => new Map(plugins.map((p) => [p.name, p]));

test('a literal path matches itself, trailing slash included, and nothing longer or shorter', () => {
  expect(matchPath('/fixture', '/fixture')).toEqual({});
  expect(matchPath('/fixture', '/fixture/')).toEqual({});
  expect(matchPath('/fixture', '/fixture/more')).toBeNull();
  expect(matchPath('/fixture/a', '/fixture')).toBeNull();
});

test(':param and * segments are read like the server does', () => {
  expect(matchPath('/sessions/:id', '/sessions/abc%20d')).toEqual({ id: 'abc d' });
  expect(matchPath('/sessions/:id', '/sessions')).toBeNull();
  expect(matchPath('/docs/*', '/docs/a/b')).toEqual({});
  expect(matchPath('/p/:plugin/:page', '/p/forum/threads')).toEqual({ plugin: 'forum', page: 'threads' });
});

test('no catalog yet is loading, an unknown path is missing, a known one carries its plugin, chain and params', () => {
  expect(resolvePluginPage(null, '/fixture')).toEqual({ state: 'loading' });
  expect(resolvePluginPage(catalog(plugin('fx', chain('/fixture'))), '/nope')).toEqual({ state: 'missing', pathname: '/nope' });
  const hit = resolvePluginPage(catalog(plugin('fx', chain('/fixture/:id'))), '/fixture/7');
  expect(hit).toMatchObject({ state: 'ready', params: { id: '7' }, plugin: { name: 'fx' }, chain: { kind: 'react' } });
});

test('a literal path beats a :param path that also matches', () => {
  const hit = resolvePluginPage(catalog(plugin('a', chain('/s/:id')), plugin('b', chain('/s/new'))), '/s/new');
  expect(hit).toMatchObject({ state: 'ready', plugin: { name: 'b' } });
});

test('Memory and Canvas own the query-string pages: they never match the generic route', () => {
  const c = catalog(plugin('time', chain('/map?view=time', 'scene')));
  expect(resolvePluginPage(c, '/map')).toEqual({ state: 'missing', pathname: '/map' });
  expect(resolvePluginPage(c, '/map?view=time')).toEqual({ state: 'missing', pathname: '/map?view=time' });
});

test('a plugin that is off is still found, so the gate can say why instead of a blank page', () => {
  const off = { ...plugin('fx', chain('/fixture')), enabled: false } as CatalogPlugin;
  expect(resolvePluginPage(catalog(off), '/fixture')).toMatchObject({ state: 'ready', plugin: { enabled: false } });
});

test('a backend older than page kinds sends none: such a page is a scene, as it always was', () => {
  expect(pageKind({ path: '/x', modules: [] } as unknown as PageChain)).toBe('scene');
  expect(pageKind(chain('/x', 'dom'))).toBe('dom');
});
