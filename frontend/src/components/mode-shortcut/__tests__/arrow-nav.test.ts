// The menu moves with the arrows: ← → along a header row, ↑ ↓ down the sidebar list; the row's ends stop; other keys do nothing.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { nextMenuLink } from '../arrow-nav';
import { arrowsBusy } from '../sequence';

const row = ['Overview', 'Search', 'Memory', 'Views'];

test('header row: → next, ← previous, ends stop', () => {
  expect(nextMenuLink(row, 'Search', 'ArrowRight', 'x')).toBe('Memory');
  expect(nextMenuLink(row, 'Search', 'ArrowLeft', 'x')).toBe('Overview');
  expect(nextMenuLink(row, 'Views', 'ArrowRight', 'x')).toBeNull();
  expect(nextMenuLink(row, 'Overview', 'ArrowLeft', 'x')).toBeNull();
});

test('sidebar list: ↓ ↑; the other axis and other keys do nothing; a non-link does nothing', () => {
  expect(nextMenuLink(row, 'Search', 'ArrowDown', 'y')).toBe('Memory');
  expect(nextMenuLink(row, 'Search', 'ArrowUp', 'y')).toBe('Overview');
  expect(nextMenuLink(row, 'Search', 'ArrowDown', 'x')).toBeNull();
  expect(nextMenuLink(row, 'Search', 'Enter', 'x')).toBeNull();
  expect(nextMenuLink(row, 'Settings', 'ArrowRight', 'x')).toBeNull();
});

test('the shortcuts leave a menu row its arrows; the rows are marked in the header, the tray and the sidebar', () => {
  const el = (axis: string) => ({ tagName: 'A', isContentEditable: false, closest: (sel: string) => (sel.includes(`[data-arrow-nav=${axis}]`) ? {} : null) }) as unknown as EventTarget;
  expect(arrowsBusy(el('x'), 'horizontal')).toBe(true);
  expect(arrowsBusy(el('x'), 'vertical')).toBe(false);
  expect(arrowsBusy(el('y'), 'vertical')).toBe(true);
  const kit = (rel: string) => readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'shared-ui', 'src', 'components', rel), 'utf8');
  expect(kit('AppHeader/AppHeader.tsx')).toContain('id="app-main-nav" data-arrow-nav="x"');
  expect(kit('SectionNav.tsx')).toContain('data-subnav data-arrow-nav="x"');
  expect(kit('AppSidebar/SidebarPanel.tsx')).toContain('data-arrow-nav="y"');
});
