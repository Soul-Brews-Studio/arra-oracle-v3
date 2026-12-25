/** The Connect group has its own icon, not the first-letter fallback "C". */
import { expect, test } from 'bun:test';
import { ICONS } from '../icons';

test('the sidebar icon set has a connect icon', () => {
  expect(ICONS.connect).toBeDefined();
});
