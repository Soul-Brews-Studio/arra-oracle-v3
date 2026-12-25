// No working vector store: the tenant gets its keyword answer and is told, never an error and never another space's note.
import { afterEach, expect, test } from 'bun:test';
import { control, search } from './_tenant-vector-fixture.ts';

afterEach(() => { control.fail = false; });

test('a failing store falls back to the tenant FTS hits with vectorAvailable false and a warning', async () => {
  control.fail = true;
  const { status, body } = await search('library', 'q=wombat&limit=5');
  expect(status).toBe(200);
  expect(body.vectorAvailable).toBe(false);
  expect(body.results.map((r) => r.id)).toEqual(['lib-keyword']);
  expect(body.warnings?.join(' ')).toContain('embedder is down');
});

test('mode=fts is unchanged: keyword only, the isolation warning, vectorAvailable false', async () => {
  const { body } = await search('library', 'q=wombat&mode=fts&limit=5');
  expect(body.vectorAvailable).toBe(false);
  expect(body.results.map((r) => r.id)).toEqual(['lib-keyword']);
  expect(body.warnings).toEqual(['Tenant-scoped HTTP search uses SQLite/FTS isolation for this request']);
});
