/** The stored half of the named-space rule (#3388): a `tenants` row of any status names a space; `default` does not. */
import { expect, test } from 'bun:test';
import { sqlite } from '@/db/index.ts';
import { namedSpaces, namedSpacesExist, storedSpaceIds } from '@/middleware/named-spaces.ts';

const add = (id: string, status: string) => sqlite
  .prepare('INSERT OR REPLACE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
  .run(id, id, status, 1, 1);

test('with only the default row there is no named space; a disabled row still names one', () => {
  sqlite.prepare("DELETE FROM tenants WHERE id <> 'default'").run();
  add('default', 'active');
  expect(namedSpacesExist({})).toBe(false);
  add('cedar', 'disabled');
  expect(storedSpaceIds()).toContain('cedar');
  expect([...namedSpaces({}).ids]).toEqual(['cedar']);
  expect(namedSpacesExist({})).toBe(true);
});
