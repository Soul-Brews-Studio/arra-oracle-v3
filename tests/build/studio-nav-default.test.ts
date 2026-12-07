import { expect, test } from 'bun:test';
import { DEFAULT_NAV } from '../../src/menu/studio-nav.ts';
import { DEFAULT_SECTIONS } from '../../frontend/shared-ui/src/sections.ts';

// The header draws the frontend copy until GET /api/menu/nav answers, and whenever it cannot. Two different defaults
// would change the menu under the reader's eyes on every page load (2026-12-07).
test('the Studio header default menu is the same on the server and in the frontend', () => {
  expect(DEFAULT_SECTIONS).toEqual(DEFAULT_NAV);
});
