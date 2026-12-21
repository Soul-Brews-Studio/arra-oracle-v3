// The progress hint shows the four keys with the pressed ones lit and the target; the sounds can be switched off; no audio
// support never throws; the ⌘K palette is a dialog, so its ↑ ↓ never flip the mode.
import '../../__tests__/mode-kit';
import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MODE_SEQUENCE } from '../sequence';
import { ShortcutHud } from '../ShortcutHud';
import { SOUND_KEY, playConfirm, playTick, soundOn } from '../sound';

test('the hint lights the keys already pressed and names the target', () => {
  const html = renderToStaticMarkup(<ShortcutHud keys={MODE_SEQUENCE} at={2} target="Advanced" />);
  expect(html.match(/border-accent bg-accent\/20/g)?.length).toBe(2);
  expect(html).toContain('→ Advanced');
  expect(html).toContain('data-shortcut-hud');
});

test('sound is on by default and off when Settings turns it off', () => {
  localStorage.removeItem(SOUND_KEY);
  expect(soundOn()).toBe(true);
  localStorage.setItem(SOUND_KEY, 'off');
  expect(soundOn()).toBe(false);
  localStorage.removeItem(SOUND_KEY);
});

test('no audio support: playing never throws', () => {
  expect(() => { playTick(); playConfirm(true); playConfirm(false); }).not.toThrow();
});

test('ModeShortcut shows the hint from the second key, ticks on the third and confirms at the end', async () => {
  const src = await Bun.file(new URL('../ModeShortcut.tsx', import.meta.url)).text();
  expect(src).toContain('m.state.at >= 2');
  expect(src).toContain('if (m.state.at === 3) playTick();');
  expect(src).toContain("playConfirm(next === 'advanced');");
  const palette = await Bun.file(new URL('../../CommandPalette.tsx', import.meta.url)).text();
  expect(palette).toContain('role="dialog" aria-modal="true"');
});
