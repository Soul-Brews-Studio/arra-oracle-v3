/** mode=vector: org, projects, type and tag apply to vector hits too, and the store is asked wider until the page fills. */
import { expect, test } from 'bun:test';
import { asked, NOISE } from './_filters-vector-fixture.ts';
import { ids } from '@tests/_support/search-filters-seed.ts';

const { default: routes } = await import('@/routes/search/routes.gen.ts');

async function vector(params: string, limit = 50) {
  const res = await routes.handle(new Request(`http://local/api/search?q=quokka&limit=${limit}&mode=vector&${params}`));
  const body = await res.json() as any;
  return { status: res.status, ids: ids(body.results ?? []), body };
}

test('org', async () => {
  expect((await vector('org=laris-co')).ids).toEqual(['a-learning', 'a-retro', 'b-finding', 'm-learning']);
});

test('several projects (plus the universal note)', async () => {
  expect((await vector('project=github.com/laris-co/alpha&project=github.com/other-org/gamma')).ids)
    .toEqual(['a-learning', 'a-retro', 'o-learning', 'u-learning']);
});

test('an owner-defined type, and several types', async () => {
  expect((await vector('type=finding')).ids).toEqual(['b-finding']);
  expect((await vector('type=finding,discord-day')).ids).toEqual(['b-finding', 'o-day']);
});

test('tag any / all', async () => {
  expect((await vector('tag=chat,infra')).ids).toEqual(['a-learning', 'm-learning', 'o-day', 'o-learning', 'u-learning']);
  expect((await vector('tag=ops,infra&match=all')).ids).toEqual(['a-learning', 'o-learning']);
});

test('combined filters', async () => {
  expect((await vector('org=laris-co&type=learning,finding&tag=ops')).ids).toEqual(['a-learning', 'b-finding']);
});

test(`the ${NOISE} better-ranked unrelated notes do not empty the page: the store is asked again, wider`, async () => {
  asked.length = 0;
  const r = await vector('org=other-org', 5);
  expect(r.ids).toEqual(['o-day', 'o-learning']);
  expect(asked.length).toBeGreaterThan(1);
  expect(asked[asked.length - 1]).toBeGreaterThan(NOISE);
});
