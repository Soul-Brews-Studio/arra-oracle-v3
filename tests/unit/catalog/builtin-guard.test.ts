/** A built-in whose server half moved to a plugin repo may be installed under its own name; a whole built-in may not. */
import { expect, test } from 'bun:test';
import { builtinOwnsName } from '@/catalog/builtin-guard.ts';
import { BUILTIN_PLUGINS } from '@/catalog/builtin.ts';
import { MOVED } from '@/catalog/moved.ts';

test('oracle-dig (Studio half built in, server half the plugin arra-oracle-dig) is installable', () => {
  expect(BUILTIN_PLUGINS.some((p) => p.name === 'oracle-dig')).toBe(true);
  expect('oracle-dig' in MOVED).toBe(true);
  expect(builtinOwnsName('oracle-dig')).toBe(false);
});

test('every other built-in keeps its name', () => {
  for (const p of BUILTIN_PLUGINS.filter((b) => !(b.name in MOVED))) expect(builtinOwnsName(p.name)).toBe(true);
});

test('a name nobody owns is free', () => {
  expect(builtinOwnsName('no-such-plugin-xyz')).toBe(false);
});
