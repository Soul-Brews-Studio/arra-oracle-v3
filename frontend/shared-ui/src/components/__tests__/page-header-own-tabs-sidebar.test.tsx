/** A page's own tabs prop still renders in sidebar chrome. */
import '../AppSidebar/__tests__/env';
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render, storage } from '../AppSidebar/__tests__/env';
import { DEFAULT_SECTIONS, setSections } from '../../sections';
import { resetChromeLayout, setChromeLayout } from '../AppShell/use-chrome-layout';
import { PageHeader } from '../PageHeader';

setSections(MENU);
beforeEach(() => { storage.clear(); resetChromeLayout(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); storage.clear(); resetChromeLayout(); });

test('sidebar chrome: the own tabs render, the section tabs do not', () => {
  setChromeLayout('sidebar');
  const out = render(createElement(PageHeader, { title: 'Summary', tabs: createElement('b', { 'data-own': '1' }, 'Own tab') }));
  expect(out).toContain('data-own="1"');
  expect(out).not.toContain('href="/activity"');
});
