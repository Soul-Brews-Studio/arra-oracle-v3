/** The mode is this browser's choice: saved on change, and read back after a reload (a fresh read of storage). */
import '../../AppSidebar/__tests__/env';
import { beforeEach, expect, test } from 'bun:test';
import { html, storage } from '../../AppSidebar/__tests__/env';
import { STUDIO_MODE_KEY, getStudioMode, resetStudioMode, setStudioMode } from '../use-studio-mode';

beforeEach(() => { storage.clear(); resetStudioMode(); });

test('switching to advanced is saved and survives a reload', () => {
  setStudioMode('advanced');
  expect(storage.getItem(STUDIO_MODE_KEY)).toBe('advanced');
  expect(html().studioMode).toBe('advanced');
  resetStudioMode();   // what a reload does: read storage again
  expect(getStudioMode()).toBe('advanced');
});

test('switching back to oracle is saved too', () => {
  setStudioMode('advanced');
  setStudioMode('oracle');
  expect(storage.getItem(STUDIO_MODE_KEY)).toBe('oracle');
  resetStudioMode();
  expect(getStudioMode()).toBe('oracle');
});
