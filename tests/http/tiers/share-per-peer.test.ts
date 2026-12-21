// Issue #3170 step 3: a tier may be shared with every peer (shared: true) or with named peers (shared: ["white"]).
// A peer's search is narrowed to the tiers shared with IT: white sees tier A, neo does not.
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { patch, tierHarness } from './_harness.ts';
import { NOTHING_SHARED, peerArgs, sharedTierKeys } from '@/mcp/peer-policy.ts';
import { mcpToolByName } from '@/tools/mcp-manifest.ts';

let h: Awaited<ReturnType<typeof tierHarness>>;
let app: { handle(r: Request): Response | Promise<Response> };
beforeAll(async () => {
  h = await tierHarness('share-per-peer');
  app = (await import('@/routes/tiers/routes.gen.ts')).default;
});
afterAll(() => h.restore());

test('white sees tier A, neo does not; a tier shared with all is seen by both', async () => {
  expect((await app.handle(patch('http://local/api/tiers/tier-a', { label: 'Tier A', shared: ['white'] }))).status).toBe(200);
  expect((await app.handle(patch('http://local/api/tiers/open', { label: 'Open', shared: true }))).status).toBe(200);

  expect((await sharedTierKeys('white')).sort()).toEqual(['open', 'tier-a']);
  expect(await sharedTierKeys('neo')).toEqual(['open']);

  const search = mcpToolByName.get('oracle_search')!;
  const as = (peer: string) => ({ authInfo: { clientId: `peer:${peer}` } });
  expect(peerArgs(as('white'), search, { query: 'x' }, await sharedTierKeys('white'))).toMatchObject({ tier: expect.arrayContaining(['tier-a']) });
  expect(peerArgs(as('neo'), search, { query: 'x' }, await sharedTierKeys('neo'))).toEqual({ query: 'x', tier: ['open'] });

  // tier A taken back from white (an empty list = nobody): neo and white both fall to the open tier only
  expect((await app.handle(patch('http://local/api/tiers/open', { shared: false }))).status).toBe(200);
  expect((await app.handle(patch('http://local/api/tiers/tier-a', { shared: [] }))).status).toBe(200);
  expect(peerArgs(as('white'), search, { query: 'x' }, await sharedTierKeys('white'))).toEqual({ query: 'x', tier: [NOTHING_SHARED] });
});
