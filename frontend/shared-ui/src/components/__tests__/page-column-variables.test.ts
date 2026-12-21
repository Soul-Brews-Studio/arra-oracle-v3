// The page column reads its gutter and its left alignment from CSS variables (grid review 2026-12-21), so a layout
// (the sidebar) moves every column by setting a variable instead of overriding margin and padding from CSS.
import { expect, test } from 'bun:test';
import { PAGE_COLUMN } from '../../tokens';

test('PAGE_COLUMN takes its desktop gutter from --page-gutter and its start from --page-align', () => {
  expect(PAGE_COLUMN).toContain('md:px-[var(--page-gutter,1.5rem)]');
  expect(PAGE_COLUMN).toContain('ms-[var(--page-align,auto)]');
  expect(PAGE_COLUMN.split(' ')).not.toContain('mx-auto');
});
