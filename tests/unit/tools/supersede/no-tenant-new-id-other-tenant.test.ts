// #3328: with no tenant named, the successor id must be the default tenant's too. Before the fix the lookup found the
// other tenant's note and only the 0032 SQLite trigger stopped the write, with a raw "invalid ... supersede chain".
import { expect, test } from 'bun:test';
import { runSupersede, seed, supersededBy, dbMod } from './_kit.ts';

test('no tenant: a default note cannot be superseded by another tenant\'s note (clean "not found")', () => {
  seed('d-old', 'default');
  seed('a-new', 'acme');
  expect(() => runSupersede(dbMod.db, { oldId: 'd-old', newId: 'a-new' })).toThrow(/New document not found: a-new/);
  expect(supersededBy('d-old')).toBeNull();
});
