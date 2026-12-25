/** AppShell: `header` draws today's header unchanged above the page; `sidebar` puts the page to the right of the sidebar. */
import '../../AppSidebar/__tests__/env';
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render } from '../../AppSidebar/__tests__/env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { AppShell } from '../AppShell';

setSections(MENU);
afterAll(() => setSections(DEFAULT_SECTIONS));

const shell = (props: { layout: 'header' | 'sidebar'; bare?: boolean }) =>
  render(createElement(AppShell, { ...props, header: createElement('header', { id: 'the-header' }, 'H') }, createElement('main', { id: 'the-page' }, 'P')));

test('header layout: the header, then the page, and no sidebar', () => {
  const markup = shell({ layout: 'header' });
  expect(markup).toBe('<header id="the-header">H</header><main id="the-page">P</main>');
});

test('sidebar layout: no header; the sidebar and the page, the page in the content column beside it', () => {
  const markup = shell({ layout: 'sidebar' });
  expect(markup).not.toContain('the-header');
  expect(markup).toContain('data-sb-shell');
  expect(markup.indexOf('sb-content')).toBeLessThan(markup.indexOf('the-page'));
  expect(markup.indexOf('the-page')).toBeLessThan(markup.indexOf('<aside'));   // the page is in drawer-content, the sidebar in drawer-side after it
});

test('bare (the sign-in page): the page alone, in either layout', () => {
  expect(shell({ layout: 'sidebar', bare: true })).toBe('<main id="the-page">P</main>');
  expect(shell({ layout: 'header', bare: true })).toBe('<main id="the-page">P</main>');
});
