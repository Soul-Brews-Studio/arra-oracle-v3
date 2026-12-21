// #3383: under all-spaces, a file owned only by private spaces is refused; one with a public owner is not.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { fileOwnedElsewhere } from '@/tools/read-owner.ts';
import { dbMod, plant, setup, teardown } from './_read-owner-kit.ts';

beforeEach(setup);
afterEach(teardown);

test('all-spaces refuses private-only owners only', () => {
  process.env.ORACLE_PRIVATE_SPACES = 'vault';
  plant('ψ/memory/p.md', 'x', 'vault');
  plant('ψ/memory/m.md', 'x', 'vault');
  plant('ψ/memory/m.md', 'x', 'cedar');
  expect(fileOwnedElsewhere(dbMod.sqlite, 'ψ/memory/p.md', undefined)).toBe(true);
  expect(fileOwnedElsewhere(dbMod.sqlite, 'ψ/memory/m.md', undefined)).toBe(false);
  expect(fileOwnedElsewhere(dbMod.sqlite, 'ψ/memory/none.md', undefined)).toBe(false);
});
