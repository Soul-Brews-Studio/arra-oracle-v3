/** Two pinned pages of one section share its icon, so each pin also draws its page name (Nat 2026-12-20). */
import { afterAll, beforeEach, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render, storage } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppSidebar } from '../AppSidebar';
import { SidebarPins } from '../SidebarPins';
import { resetNavState, setNavLayout } from '../nav-store';
import { resetSidebarState } from '../sidebar-store';

setSections(MENU);
beforeEach(() => { storage.clear(); resetNavState(); resetSidebarState(); });
afterAll(() => { setSections(DEFAULT_SECTIONS); storage.clear(); resetNavState(); resetSidebarState(); });

test('each pin shows its page name as text, not only an icon', () => {
  setNavLayout({ v: 1, order: [], place: {}, hidden: [], pinned: ['/summary', '/ask'] });
  const html = render(createElement(AppSidebar, null, createElement(SidebarPins)), '/summary');
  expect(html).toContain('<span class="sb-pinname">Summary</span>');
  expect(html).toContain('<span class="sb-pinname">Ask</span>');
});
