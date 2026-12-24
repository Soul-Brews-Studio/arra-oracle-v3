/** GET /api/v1/stats lists vector rows per collection, not one number (#3177). */
import { expect, test } from 'bun:test';
import { Elysia } from 'elysia';
import { setupMultiFixture } from '@tests/http/search/_multi-fixture.ts';

setupMultiFixture();
const { sqlite } = await import('@/db/index.ts');
const { default: statsRoute } = await import('@/routes/health/stats.ts');

function job(id: string, modelKey: string, status: string) {
  sqlite.prepare(`INSERT INTO indexing_jobs (id, doc_id, model_key, collection, status) VALUES (?, ?, ?, ?, ?)`)
    .run(id, `doc-${id}`, modelKey, `col_${modelKey}`, status);
}

test('vector.collections: key, model, dims, rows, primary, enabled, pending_jobs; old fields kept', async () => {
  for (let i = 0; i < 4; i++) job(`g${i}`, 'gemma-ane', i === 0 ? 'claimed' : 'pending');
  job('g-done', 'gemma-ane', 'done');
  job('b0', 'bge-m3', 'pending');

  const res = await new Elysia().use(statsRoute).handle(new Request('http://local/api/stats'));
  const body = await res.json() as any;
  expect(res.status).toBe(200);

  // the fields clients already read: count and collection are the primary's
  expect(body.vector).toMatchObject({ enabled: true, count: 3, collection: 'col_gemma' });

  const byKey = Object.fromEntries(body.vector.collections.map((c: any) => [c.key, c]));
  expect(Object.keys(byKey).sort()).toEqual(['bge-m3', 'blank', 'down', 'gemma-ane', 'off']);
  expect(byKey['gemma-ane']).toEqual({ key: 'gemma-ane', model: 'col_gemma', dims: null, rows: 3, primary: true, enabled: true, pending_jobs: 4 });
  expect(byKey['bge-m3']).toMatchObject({ rows: 3, primary: false, enabled: true, pending_jobs: 1 });
  expect(byKey.blank).toMatchObject({ rows: 0, pending_jobs: 0 });
  // a store that will not open: rows null and why, stats still 200
  expect(byKey.down).toMatchObject({ rows: null, error: 'connection refused', enabled: true });
  expect(byKey.off).toMatchObject({ rows: null, enabled: false });
});
