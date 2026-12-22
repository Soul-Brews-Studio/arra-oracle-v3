// Notes an earlier build stored under another case of the id (`Cedar`) stay readable by their space, on list and search, and
// stay out of every other space (#3388). Nothing is moved: the rows keep the spelling they were stored with.
import { afterEach, expect, test } from 'bun:test';
import { ask, dbMod, COUNTS, OLD_CASE_NOTES, TERM, restoreTokens, tokens } from '@tests/_support/space-case-kit.ts';

afterEach(restoreTokens);
const ids = (body: any): string[] => body.results.map((row: { id: string }) => row.id);

test('cedar lists and finds the notes stored as Cedar', async () => {
  tokens(undefined);
  const list = await ask('/api/list?limit=100', { 'X-Oracle-Tenant': 'cedar' });
  expect(list.body.total).toBe(COUNTS.cedar + OLD_CASE_NOTES);
  expect(ids(list.body)).toContain('oldcase-0');
  const search = await ask(`/api/search?q=${TERM}&mode=fts&limit=100`, { 'X-Oracle-Tenant': 'cedar' });
  expect(search.body.total).toBe(COUNTS.cedar + OLD_CASE_NOTES);
  expect(ids(search.body)).toContain('oldcase-1');
});

test('another space and the default space do not get them', async () => {
  tokens(undefined);
  expect(ids((await ask('/api/list?limit=100', { 'X-Oracle-Tenant': 'blue-river' })).body).some((id) => id.startsWith('oldcase-'))).toBe(false);
  expect(ids((await ask('/api/list?limit=100')).body).some((id) => id.startsWith('oldcase-'))).toBe(false);
});

test('the rows were not rewritten', () => {
  const row = dbMod.sqlite.prepare('SELECT tenant_id FROM oracle_documents WHERE id = ?').get('oldcase-0') as { tenant_id: string };
  expect(row.tenant_id).toBe('Cedar');
});
