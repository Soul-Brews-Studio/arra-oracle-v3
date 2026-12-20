/** Sidebar chrome lists the section's pages already: PageHeader draws no second row of them (Nat 2026-12-21). */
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

test('sidebar chrome: no section tab links, the spacing row stays', () => {
  setChromeLayout('sidebar');
  const out = render(createElement(PageHeader, { title: 'Summary' }));
  expect(out).not.toContain('role="tab"');
  expect(out).not.toContain('href="/activity"');
  expect(out).toContain('data-page-tabs');
});
