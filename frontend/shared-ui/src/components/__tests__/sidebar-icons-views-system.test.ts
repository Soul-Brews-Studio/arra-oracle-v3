import { expect, test } from 'bun:test';
import { ICONS } from '../AppSidebar/icons';

test('views and system have a drawn icon, not the letter fallback', () => {
  expect(ICONS.views).toBeDefined();
  expect(ICONS.system).toBeDefined();
});
