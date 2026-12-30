// A named space is searched by meaning: a note of its own with no word in common with the query comes back.
import { expect, test } from 'bun:test';
import { search } from './_tenant-vector-fixture.ts';

test('hybrid in a tenant returns its vector-only hit, with the real mode and vectorAvailable true', async () => {
  const { status, body } = await search('library', 'q=wombat&limit=5');
  expect(status).toBe(200);
  expect(body.mode).toBe('hybrid');
  expect(body.vectorAvailable).toBe(true);
  expect(body.warnings ?? []).not.toContain('Tenant-scoped HTTP search uses SQLite/FTS isolation for this request');
  const byId = new Map(body.results.map((r) => [r.id, r]));
  expect(byId.get('lib-meaning')?.source).toBe('vector'); // no keyword overlap: only the vector leg finds it
  expect(byId.get('lib-keyword')?.source).toBe('hybrid'); // both legs
});

test('mode=vector in a tenant answers by meaning alone', async () => {
  const { body } = await search('library', 'q=wombat&mode=vector&limit=5');
  expect(body.mode).toBe('vector');
  expect(body.vectorAvailable).toBe(true);
  expect(body.results.map((r) => r.id)).toEqual(['lib-meaning', 'lib-keyword']);
});
