// A page Oracle mode does not list still opens by URL (deep links never 404); it shows a note on top, in both layouts.
import { afterAll, expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { AppShell, DEFAULT_SECTIONS, setSections, setStudioMode } from '@ui-oracle/shared-ui';
import { FULL } from '../../../shared-ui/src/components/AppShell/__tests__/mode-menu';

setSections(FULL);
afterAll(() => { setSections(DEFAULT_SECTIONS); setStudioMode('advanced'); });

const shell = (layout: 'header' | 'sidebar', at: string) =>
  draw(<AppShell layout={layout} header={<header>H</header>}><main id="the-page">P</main></AppShell>, at);

for (const layout of ['sidebar', 'header'] as const) {
  test(`${layout}: a hidden page (Menu editor) opens with the note, and the page itself is there`, () => {
    setStudioMode('oracle');
    const markup = shell(layout, '/menu');
    expect(markup).toContain('data-advanced-note');
    expect(markup).toContain('Advanced page —');
    expect(markup).toContain('switch to Advanced');
    expect(markup).toContain('id="the-page"');
    expect(markup.indexOf('data-advanced-note')).toBeLessThan(markup.indexOf('id="the-page"'));
  });
}

test('a page Oracle mode lists has no note (Search, and a note opened from it under /doc)', () => {
  setStudioMode('oracle');
  expect(shell('sidebar', '/search')).not.toContain('data-advanced-note');
  expect(shell('header', '/feed')).not.toContain('data-advanced-note');
});

test('Advanced never shows the note', () => {
  setStudioMode('advanced');
  expect(shell('sidebar', '/menu')).not.toContain('data-advanced-note');
  expect(shell('header', '/a-plugin-page-the-menu-does-not-list')).not.toContain('data-advanced-note');
});
