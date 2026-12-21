/** Oracle mode: the sidebar and the header both draw Search, Feed, Brain, Traces, Connect and Settings, and nothing else of the menu. */
import '../../AppSidebar/__tests__/env';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { hrefs, render } from '../../AppSidebar/__tests__/env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { SectionLinks, SectionSubnav } from '../../SectionNav';
import { AppSidebar } from '../../AppSidebar/AppSidebar';
import { FULL, ORACLE_PATHS } from './mode-menu';
import { setStudioMode } from '../use-studio-mode';

beforeAll(() => { setSections(FULL); setStudioMode('oracle'); });
afterAll(() => { setSections(DEFAULT_SECTIONS); setStudioMode('advanced'); });

const sidebar = () => hrefs(render(createElement(AppSidebar, null, 'page')));
const header = (at: string) => hrefs(render(createElement('div', null, createElement(SectionLinks), createElement(SectionSubnav)), at));

test('the sidebar links to the six pages of Oracle mode, in order, and to no other', () => {
  expect(sidebar()).toEqual(ORACLE_PATHS);
});

test('the sidebar groups are Search, Feed, Memory, Connect and Settings; no other group', () => {
  const markup = render(createElement(AppSidebar, null, 'page'));
  expect([...markup.matchAll(/aria-controls="sb-sub-([a-z-]+)"/g)].map((m) => m[1])).toEqual(['search', 'feed', 'memory', 'connect', 'settings']);
});

test('the header draws the same pages: the section pills, then the tabs of Memory', () => {
  expect(header('/traces')).toEqual(['/search', '/feed', '/map?view=brain', '/connect', '/settings', '/map?view=brain', '/traces']);
  const all = new Set(ORACLE_PATHS.flatMap((p) => header(p)));
  expect([...all].sort()).toEqual([...ORACLE_PATHS].sort());
});
