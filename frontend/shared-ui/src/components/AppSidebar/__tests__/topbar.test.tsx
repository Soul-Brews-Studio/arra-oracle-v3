/** Sidebar mode's shared top bar: section / page breadcrumb from the menu, and the app's actions on the right, on every page. */
import './env';
import { afterAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { MENU, render } from './env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { TopBar } from '../TopBar';

setSections(MENU);
afterAll(() => setSections(DEFAULT_SECTIONS));

test('breadcrumb names the section and the page', () => {
  const html = render(createElement(TopBar), '/activity');
  expect(html).toContain('Overview');
  expect(html).toContain('Activity');
  expect(html).toMatch(/data-current="true"[^>]*>(<span[^>]*>\/<\/span>)?Activity/);
});

test('a one-page section shows its name once', () => {
  const html = render(createElement(TopBar), '/ask');
  expect(html.match(/class="sb-crumb"/g)?.length).toBe(1);
});

test('actions render at the right end', () => {
  const html = render(createElement(TopBar, { actions: createElement('button', { id: 'act' }, 'x') }));
  expect(html).toContain('class="sb-actions"');
  expect(html).toContain('id="act"');
});
