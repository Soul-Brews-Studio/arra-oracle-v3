/** ?org= matches every project under the org, case-insensitively, and nothing without a project. */
import { expect, test } from 'bun:test';
import { search } from './_filters-fixture.ts';

test('org=laris-co: every laris-co project, whatever its stored case; no other org, no project-less note', async () => {
  const bare = await search('org=laris-co');
  expect(bare.status).toBe(200);
  expect(bare.ids).toEqual(['a-learning', 'a-retro', 'b-finding', 'm-learning']);
  expect(bare.body.filters).toEqual({ org: ['github.com/laris-co'] });
});

test('org=GitHub.com/LARIS-CO is the same org', async () => {
  expect((await search('org=GitHub.com/LARIS-CO')).ids).toEqual(['a-learning', 'a-retro', 'b-finding', 'm-learning']);
});

test('several orgs are ORed; a repo path is refused as an org', async () => {
  expect((await search('org=other-org,laris-co')).ids).toHaveLength(6);
  const bad = await search('org=laris-co/alpha');
  expect(bad.status).toBe(400);
  expect(bad.body.error).toContain('Invalid org');
});
