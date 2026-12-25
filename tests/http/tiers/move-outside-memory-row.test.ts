// A tier move and a stored note whose file is not under the root's ψ/memory. POST /api/tiers/move (an agent's call,
// as the MCP proxy maps oracle_tier_move) and PUT /api/learn/:id with `tier` both move the row. A note whose file is
// ours to edit gets `tier:` in its own frontmatter; a plugin's document, which has no file, gets an override entry.
import { expect, test } from 'bun:test';
import { OUTSIDE, read, routesOf, row, seed } from '@tests/_support/note-writers-kit.ts';

const { default: tierRoutes } = await import('@/routes/tiers/routes.gen.ts');
const { default: learnRoutes } = await import('@/routes/learn/routes.gen.ts');
const { proxyRequestForTool } = await import('@/mcp/http-proxy.ts');
const tiers = routesOf(tierRoutes);
const learn = routesOf(learnRoutes);
const AGENT = { 'x-arra-client': 'mcp' };
const [outbox, vault, plugin] = OUTSIDE;
seed({ ...outbox, file: true });
seed({ ...vault, file: true });
seed(plugin);

test.each([[outbox.sourceFile, outbox.id], [vault.sourceFile, vault.id]])('the note at %s moves to a tier and its file says so', async (sourceFile, id) => {
  const mapped = proxyRequestForTool('oracle_tier_move', { source_file: sourceFile, tier: 'principle' })!;
  expect(mapped).toMatchObject({ method: 'POST', path: '/api/tiers/move' });
  const res = await tiers(mapped.method, mapped.path, mapped.body, AGENT);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toEqual({ ok: true, wrote: 'frontmatter', reindexed: 1 });
  expect(row(id)).toMatchObject({ tier: 'principle', source_file: sourceFile });
  expect(read(sourceFile)).toContain('tier: principle');
});

test('a plugin\'s document moves to a tier through an override entry', async () => {
  const res = await tiers('POST', '/api/tiers/move', { source_file: plugin.sourceFile, tier: 'principle' }, AGENT);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toEqual({ ok: true, wrote: 'override', reindexed: 1 });
  expect(row(plugin.id)).toMatchObject({ tier: 'principle', source_file: plugin.sourceFile });
  expect(JSON.parse(read('ψ/memory/tier-overrides.json'))).toMatchObject({ [plugin.sourceFile]: 'principle' });
});

test.each(OUTSIDE.map((doc) => [doc.sourceFile, doc.id]))('PUT /api/learn/:id with a tier moves the note at %s', async (sourceFile, id) => {
  const res = await learn('PUT', `/api/learn/${id}`, { tier: 'archive' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body).toMatchObject({ id, tier: 'archive', sourceFile });
  expect(row(id)).toMatchObject({ tier: 'archive', source_file: sourceFile });
});
