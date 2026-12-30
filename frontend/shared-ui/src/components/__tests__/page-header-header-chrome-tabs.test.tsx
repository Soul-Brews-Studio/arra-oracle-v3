/** Header chrome with no tray slot keeps today's inline section tab row. */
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

test('header chrome, no tray slot: the section tabs are drawn', () => {
  setChromeLayout('header');
  const out = render(createElement(PageHeader, { title: 'Summary' }));
  expect(out).toContain('href="/activity"');
  expect(out).toContain('role="tab"');
});
