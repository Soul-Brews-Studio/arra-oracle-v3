// The Settings mode card carries the shortcut-sound switch, on by default.
import { expect, test } from 'bun:test';
import { draw } from './mode-kit';
import { StudioModeCard } from '../StudioModeCard';

test('the card has the sound switch, checked by default', () => {
  localStorage.removeItem('arra:shortcut-sound');
  const html = draw(<StudioModeCard />);
  expect(html).toContain('data-shortcut-sound');
  expect(html).toMatch(/type="checkbox"[^>]*checked=""/);
});
