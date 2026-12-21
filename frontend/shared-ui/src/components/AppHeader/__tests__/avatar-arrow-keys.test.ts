/** Arrow keys move focus round the avatar row like a radio group; Home and End jump; other keys are left alone. */
import { expect, test } from 'bun:test';
import { moveFocus } from '../space-options';

test('right/down next, left/up previous, wrapping; Home/End; other keys null', () => {
  expect(moveFocus(0, 'ArrowRight', 4)).toBe(1);
  expect(moveFocus(3, 'ArrowDown', 4)).toBe(0);
  expect(moveFocus(0, 'ArrowLeft', 4)).toBe(3);
  expect(moveFocus(2, 'ArrowUp', 4)).toBe(1);
  expect(moveFocus(2, 'Home', 4)).toBe(0);
  expect(moveFocus(0, 'End', 4)).toBe(3);
  expect(moveFocus(1, 'Enter', 4)).toBeNull();
  expect(moveFocus(0, 'ArrowRight', 0)).toBeNull();
});
