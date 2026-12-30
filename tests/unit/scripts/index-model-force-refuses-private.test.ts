// #3383: a rebuild that replaces the whole collection must not silently erase private vectors.
import { expect, test } from 'bun:test';
import { replaceRefusal } from '@/scripts/index-model-rows.ts';

const base = { force: false, canDelete: true, privateCount: 3, dropPrivate: false };

test('--force with private ids present refuses and names the count', () => {
  const msg = replaceRefusal({ ...base, force: true });
  expect(msg).toContain('3 private-space vector(s)');
  expect(msg).toContain('--drop-private');
});

test('a store without deleteDocuments refuses too', () => {
  expect(replaceRefusal({ ...base, canDelete: false })).toContain('cannot delete single ids');
});

test('--drop-private lets the rebuild go ahead', () => {
  expect(replaceRefusal({ ...base, force: true, dropPrivate: true })).toBeNull();
});

test('an incremental run on a store that can delete is fine, and so is a store with no private ids', () => {
  expect(replaceRefusal(base)).toBeNull();
  expect(replaceRefusal({ ...base, force: true, privateCount: 0 })).toBeNull();
});
