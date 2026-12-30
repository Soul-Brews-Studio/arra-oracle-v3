import { afterEach, describe, expect, test } from 'bun:test';
import { DEFAULT_SECTIONS, activeTab, asSections, getSections, sectionFor, setSections, tabMatches, type Section } from '../sections';

const at = (url: string) => { const u = new URL(url, 'http://x'); return { p: u.pathname, q: u.searchParams }; };
const section = (url: string) => { const { p, q } = at(url); return sectionFor(p, q)?.key ?? null; };
const tab = (url: string) => { const { p, q } = at(url); return activeTab(p, q)?.label ?? null; };

afterEach(() => setSections(DEFAULT_SECTIONS));

describe('five-section navigation', () => {
  test('five sections, no Tools, no Hub (Hub left for the arra-hub plugin; Workspace left with its last built-in tabs: the forum and fleet-log plugins bring it back when installed)', () => {
    expect(DEFAULT_SECTIONS.map((s) => s.label)).toEqual(['Overview', 'Search', 'Memory', 'System', 'Settings']);
    expect(getSections()).toBe(DEFAULT_SECTIONS);
  });
  test('every page lands in exactly one section', () => {
    const cases: Record<string, string> = {
      '/': 'overview', '/activity': 'overview', '/pulse': 'overview',
      '/system/summary': 'system', '/status': 'system', '/tools/metrics': 'system',
      '/search': 'search', '/doc/abc': 'search', '/vector': 'search', '/vector/compare': 'search',
      '/vector/search': 'search', '/vector/index': 'search', '/playground': 'search', '/compare': 'search',
      '/memory': 'memory', '/oracle-dig': 'memory', '/dig': 'memory',
      '/traces': 'search', '/traces/abc': 'search',
      '/settings': 'settings', '/plugins': 'settings', '/menu': 'settings',
      '/settings/tiers': 'settings', '/tools/mcp': 'settings', '/tools/mcp/oracle_search': 'settings', '/tools/config': 'settings',
      '/storage': 'system', '/audit': 'system',
    };
    for (const [url, key] of Object.entries(cases)) expect([url, section(url)]).toEqual([url, key]);
    for (const url of Object.keys(cases)) {
      const { p, q } = at(url);
      const hits = DEFAULT_SECTIONS.filter((s) => s.tabs.some((t) => tabMatches(t, p, q)));
      expect([url, hits.length]).toEqual([url, 1]);
    }
  });
  test('exactly one tab is active: the most specific match', () => {
    expect(tab('/vector')).toBe('Vector');
    expect(tab('/vector/compare')).toBe('Compare models');
    expect(tab('/doc/abc')).toBe('Search');
    expect(tab('/')).toBe('Activity');
    expect(tab('/activity')).toBe('Activity');
    expect(tab('/system/summary')).toBe('Summary');
  });
  test('the map views are the `views` plugin\'s tabs: the baked default has none, a menu that carries them matches them', () => {
    expect(section('/map')).toBeNull();
    expect(section('/map?view=planets')).toBeNull();
    setSections([{ key: 'memory', label: 'Memory', tabs: [
      { label: 'Map', path: '/map' }, { label: 'Planets', path: '/map?view=planets', also: ['/planets'] },
      { label: 'Map 3D', path: '/map?view=map3d' }, { label: 'Graph 3D', path: '/map?view=graph3d' }] }]);
    expect(tab('/map')).toBe('Map');
    expect(tab('/map?view=planets')).toBe('Planets');
    expect(tab('/map?view=map3d&q=x')).toBe('Map 3D');
    expect(tab('/planets')).toBe('Planets');
  });
  test('memory tiers (2026-12-08): Memory has one Tiers tab; History is gone and its pages moved (Traces under Search, the rest are tiers)', () => {
    expect(tab('/memory?tier=handoff')).toBe('Tiers');
    expect(tab('/traces')).toBe('Traces');
    expect(section('/traces')).toBe('search');
    expect(DEFAULT_SECTIONS.some((s) => s.key === 'history')).toBe(false);
    for (const gone of ['/superseded', '/evolution', '/handoff', '/learn']) expect([gone, section(gone)]).toEqual([gone, null]);
  });
  test('the Knowledge Feed (2026-12-21) is a Memory tab, before Tiers', () => {
    expect([section('/feed'), tab('/feed')]).toEqual(['memory', 'Feed']);
    expect(DEFAULT_SECTIONS.find((s) => s.key === 'memory')?.tabs.map((t) => t.label)).toEqual(['Feed', 'Tiers', 'ψ Vaults', 'Dig']);
  });
  test('the tier editor is its own Settings tab, and Access is not highlighted on it', () => {
    expect(tab('/settings/tiers')).toBe('Memory tiers');
    expect(tab('/settings')).toBe('Access');
  });
  test('unknown paths belong to no section', () => {
    expect(section('/nope')).toBeNull();
    expect(section('/feeds')).toBeNull();
    expect(section('/schedule')).toBeNull();
    expect(section('/overview-ish')).toBeNull();
  });
});

describe('a menu from the server', () => {
  test('replaces the default, and matching follows it', () => {
    const custom: Section[] = [
      { key: 'find', label: 'Find', tabs: [{ label: 'Vector', path: '/vector' }, { label: 'Ask', path: '/ask' }] },
      { key: 'models', label: 'Models', tabs: [{ label: 'Compare', path: '/compare', also: ['/vector/compare'] }] },
    ];
    setSections(custom);
    expect(section('/ask')).toBe('find');
    // The more specific path wins even across sections.
    expect(section('/vector/compare')).toBe('models');
    expect(section('/traces')).toBeNull();
  });
  test('a menu that cannot be drawn is not taken', () => {
    expect(asSections([{ key: 'a', label: 'A', tabs: [{ label: 'T', path: '/t' }] }])).not.toBeNull();
    for (const bad of [null, [], {}, [{ key: 'a', label: 'A', tabs: [] }], [{ key: 'a', label: 'A', tabs: [{ label: 'T', path: '//evil.example' }] }],
      [{ key: 'a', label: 'A', tabs: [{ label: 'T', path: '/t', also: ['https://x'] }] }]]) {
      expect(asSections(bad)).toBeNull();
    }
  });
});

test('Content types is the Settings tab right after Memory tiers', () => {
  const settings = DEFAULT_SECTIONS.find((s) => s.key === 'settings')!.tabs.map((t) => t.label);
  expect(settings.indexOf('Content types')).toBe(settings.indexOf('Memory tiers') + 1);
  expect(section('/settings/content-types/decision')).toBe('settings');
});
