// `shared` takes true, false, or a list of peer names (#3170 step 3). A list is stored sorted and unique; an empty
// list means nobody; a bad name or a non-list is refused; Archive refuses a list as it refuses true.
import { expect, test } from 'bun:test';
import { defaultTiers } from '@/tiers/defaults.ts';
import { shareOf, sharedWith, validateTiers } from '@/tiers/validate.ts';

test('shared lists are normalised, checked, and matched by peer name', () => {
  expect(shareOf(['white', 'neo', 'white'])).toEqual(['neo', 'white']);
  expect(shareOf([])).toBeUndefined();
  expect(shareOf(false)).toBeUndefined();
  expect(shareOf(true)).toBe(true);
  expect(shareOf(['White Oracle'])).toBeNull();
  expect(shareOf('white')).toBeNull();
  expect(sharedWith(['white'], 'white')).toBe(true);
  expect(sharedWith(['white'], 'neo')).toBe(false);
  expect(sharedWith(true, 'neo')).toBe(true);
  expect(sharedWith(undefined, 'neo')).toBe(false);

  const ok = validateTiers(defaultTiers().map((t) => (t.key === 'bible' ? { ...t, shared: ['white'] } : t)));
  expect(ok.ok && ok.tiers.find((t) => t.key === 'bible')!.shared).toEqual(['white']);
  expect(validateTiers(defaultTiers().map((t) => (t.key === 'bible' ? { ...t, shared: [1] } : t))).ok).toBe(false);
  expect(validateTiers(defaultTiers().map((t) => (t.locked ? { ...t, shared: ['white'] } : t))).ok).toBe(false);
});
