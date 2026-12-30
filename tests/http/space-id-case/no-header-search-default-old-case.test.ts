// A keyword search with no tenant header is the default space's (#3388): it returns the notes an earlier build stored
// as `Default` too, the same as an explicit `default` header and as the list do. Another space's notes stay out.
import { expect, test } from 'bun:test';
import { ask, dbMod, insert, COUNTS, TERM } from '@tests/_support/all-spaces-kit.ts';

const base = Date.UTC(2026, 11, 21);
dbMod.sqlite.prepare('INSERT OR IGNORE INTO tenants (id, name, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run('Default', 'Default', 'active', base, base);
insert('olddefault-0', 'Default', 'ψ/memory/olddefault-0.md', base + 300);
insert('olddefault-1', 'Default', 'ψ/memory/olddefault-1.md', base + 301);
dbMod.forgetSpaceSpellingsForTests();

const search = (headers: Record<string, string> = {}) => ask(`/api/search?q=${TERM}&mode=fts&limit=100`, headers);
const ids = (body: any): string[] => body.results.map((row: { id: string }) => row.id);

test('no header finds the notes stored as Default', async () => {
  const found = await search();
  expect(found.body.total).toBe(COUNTS.default + 2);
  expect(ids(found.body)).toEqual(expect.arrayContaining(['olddefault-0', 'olddefault-1']));
});

test('it is the same answer as the explicit default header and the list', async () => {
  expect((await search({ 'X-Oracle-Tenant': 'default' })).body.total).toBe(COUNTS.default + 2);
  expect((await ask('/api/list?limit=100')).body.total).toBe(COUNTS.default + 2);
});

test('no note of another space comes with it', async () => {
  expect(ids((await search()).body).some((id) => id.startsWith('blue-') || id.startsWith('cedar-'))).toBe(false);
});
