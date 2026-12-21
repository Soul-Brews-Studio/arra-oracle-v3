/** The Feed group has its own icon, not the first-letter fallback "F". */
import { expect, test } from 'bun:test';
import { ICONS } from '../icons';

test('the sidebar icon set has a feed icon', () => {
  expect(ICONS.feed).toBeDefined();
});
