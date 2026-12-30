// The sidebar layout moves the page column by setting the column's variables only: it used to override the column's
// margin and padding (padding-inline: 2rem), so its gutter was 32 px while PAGE_COLUMN said 24 (grid review 2026-12-21).
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const css = readFileSync(join(import.meta.dir, '../AppSidebar/sidebar.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

test('sidebar.css sets only --page-* variables for the page column, never its margin or padding', () => {
  expect(rules.filter((r) => r.selector.includes('data-page-column')).map((r) => r.selector)).toEqual([]);
  const column = rules.filter((r) => r.body.includes('--page-'));
  expect(column.length).toBeGreaterThan(0);
  for (const r of column) {
    const props = r.body.split(';').map((d) => d.split(':')[0].trim()).filter(Boolean);
    expect(props.every((p) => p.startsWith('--page-'))).toBe(true);
  }
  expect(css).toMatch(/--page-align:\s*0px/);
});
