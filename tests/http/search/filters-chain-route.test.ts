/** POST /api/v1/search/chain refuses an unknown type or a repo path as an org, before any search runs. */
import { expect, test } from 'bun:test';
import searchRoutes from '@/routes/search/routes.gen.ts';

const post = (body: object) => searchRoutes.handle(new Request('http://localhost/api/v1/search/chain', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));

test('an unknown type answers 400 with the known ones', async () => {
  const res = await post({ query: 'quokka', type: ['nonesuch'] });
  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: string }).error).toContain('Known types: all');
});

test('a repo path as org answers 400', async () => {
  expect((await post({ query: 'quokka', org: 'laris-co/alpha' })).status).toBe(400);
});
