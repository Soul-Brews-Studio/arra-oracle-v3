/** Advanced is today's Studio: the same menu fixture draws every page, and the filter hands the menu back untouched. */
import '../../AppSidebar/__tests__/env';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createElement } from 'react';
import { hrefs, render } from '../../AppSidebar/__tests__/env';
import { DEFAULT_SECTIONS, setSections } from '../../../sections';
import { sectionsForMode } from '../../../sections-mode';
import { AppSidebar } from '../../AppSidebar/AppSidebar';
import { FULL, FULL_PATHS } from './mode-menu';
import { setStudioMode } from '../use-studio-mode';

beforeAll(() => { setSections(FULL); setStudioMode('advanced'); });
afterAll(() => setSections(DEFAULT_SECTIONS));

test('the sidebar links to every page of the menu', () => {
  expect(hrefs(render(createElement(AppSidebar, null, 'page')))).toEqual(FULL_PATHS);
});

test('the filter returns the very same menu in advanced, and in oracle a strict part of it', () => {
  expect(sectionsForMode(FULL, 'advanced')).toBe(FULL);
  expect(sectionsForMode(FULL, 'oracle')).not.toEqual(FULL);
});
