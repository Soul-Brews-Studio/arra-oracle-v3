/** GET /api/search?model=multi asks every enabled collection and fuses by reciprocal rank (#3176). */
import { expect, test } from 'bun:test';
import { setupMultiFixture } from './_multi-fixture.ts';

const fixture = setupMultiFixture();
const { default: searchRoutes } = await import('@/routes/search/routes.gen.ts');

test('?model=multi fuses gemma-ane and bge-m3 by rank, names who found each and who was skipped', async () => {
  const res = await searchRoutes.handle(new Request('http://local/api/search?q=anything&mode=vector&model=multi&limit=10'));
  const body = await res.json() as any;
  expect(res.status).toBe(200);

  // old behaviour (higher raw score wins): d, a, e, b, c. By rank: a (both) > d (bge #1) > b (gemma #2) > c (gemma #3, primary wins the tie) > e.
  expect(body.results.map((r: any) => r.id)).toEqual(['a', 'd', 'b', 'c', 'e']);
  const a = body.results[0];
  expect(a.models).toEqual(['gemma-ane', 'bge-m3']);
  expect(a.ranks).toEqual({ 'gemma-ane': 1, 'bge-m3': 2 });
  expect(body.results.find((r: any) => r.id === 'd').models).toEqual(['bge-m3']);

  expect(body.model).toBe('multi');
  expect(body.models).toEqual([
    { key: 'gemma-ane', hits: 3 },
    { key: 'bge-m3', hits: 3 },
    { key: 'blank', hits: 0, skipped: 'empty' },
    { key: 'down', hits: 0, skipped: 'connection refused' },
  ]);
  expect(fixture.asked).not.toContain('off'); // a disabled collection is never asked
});
