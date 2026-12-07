import { expect, test } from 'bun:test';
import { filesOf } from '../CountCard';

test('files of some types, all types, or nothing until counted', () => {
  const files = { learning: 56_200, retro: 2_151, principle: 457 };
  expect(filesOf(files, ['retro'])).toBe(2_151);
  expect(filesOf(files)).toBe(58_808);
  expect(filesOf(undefined, ['retro'])).toBeUndefined();
});
