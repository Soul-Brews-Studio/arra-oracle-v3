/**
 * GET /api/federation/peers: the Studio Federation view (issue #3170 step 4, src/federation/peer-view.ts). Per paired
 * oracle: the tiers it may search with their note counts, and its last calls on /mcp from the audit log. Read-only,
 * never a token. ?calls= 1..50 (10) calls per peer.
 */
import { t } from 'elysia';
import { getSetting, sqlite } from '@/db/index.ts';
import { federationView } from '@/federation/peer-view.ts';
import { livePeers } from '@/mcp/peer-tokens.ts';
import { tierCounts } from '@/tiers/queries.ts';
import { loadTiers } from '@/tiers/store.ts';
import { route } from '../route.ts';

export default route('GET /api/federation/peers', (app, path) => app.get(path, ({ query }) => {
  const tiers = loadTiers(getSetting);
  const { counts } = tierCounts(sqlite, tiers.map((tier) => tier.key));
  const calls = Number(query.calls);
  return federationView(sqlite, { tiers, counts, live: livePeers(), calls: Number.isSafeInteger(calls) ? calls : undefined });
}, {
  query: t.Object({ calls: t.Optional(t.String()) }),
  detail: { tags: ['federation'], menu: { group: 'hidden' }, summary: 'Paired oracles: tiers shared with each (note counts) and their last /mcp calls' },
}));
