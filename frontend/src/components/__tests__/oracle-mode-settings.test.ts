// Oracle mode keeps Settings in its menu: only the outer menu is simple (Nat 2026-12-21).
import './mode-kit';
import { expect, test } from 'bun:test';
import { DEFAULT_SECTIONS } from '@ui-oracle/shared-ui';
import { sectionsForMode } from '../../../shared-ui/src/sections-mode';

test('Oracle mode ends with a Settings group holding /settings', () => {
  const sections = sectionsForMode(DEFAULT_SECTIONS, 'oracle');
  expect(sections.at(-1)).toEqual({ key: 'settings', label: 'Settings', tabs: [expect.objectContaining({ path: '/settings' })] });
});
