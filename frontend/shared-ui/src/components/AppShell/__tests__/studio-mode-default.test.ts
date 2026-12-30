/** A browser that never chose draws Oracle mode (Nat 2026-12-21: Oracle mode is the default). */
import '../../AppSidebar/__tests__/env';
import { expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { STUDIO_MODE_KEY, getStudioMode, resetStudioMode } from '../use-studio-mode';

test('with nothing saved the mode is oracle, and html says so', () => {
  storage.clear();
  resetStudioMode();
  expect(storage.getItem(STUDIO_MODE_KEY)).toBeNull();
  expect(getStudioMode()).toBe('oracle');
  expect(html().studioMode).toBe('oracle');
});

test('an unknown saved value is not advanced', () => {
  storage.setItem(STUDIO_MODE_KEY, 'expert');
  resetStudioMode();
  expect(getStudioMode()).toBe('oracle');
});
