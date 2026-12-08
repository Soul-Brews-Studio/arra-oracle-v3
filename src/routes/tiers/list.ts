import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { currentTiers } from '@/tiers/api.ts';
import { tierCounts } from '@/tiers/queries.ts';
import { route } from '../route.ts';

export default route('GET /api/tiers', (app, path) => app.get(path, ({ query }) => {
  const now = currentTiers();
  if (query.counts !== 'true' && query.counts !== '1') return now;
  // oracle_tiers: the same list with each tier's row count, and the Superseded count (GET /api/tiers/counts)
  const { counts, superseded } = tierCounts(sqlite, now.tiers.map((tier) => tier.key));
  return { tiers: now.tiers.map((tier) => ({ ...tier, count: counts[tier.key] ?? 0 })), views: now.views, human_move: now.human_move, superseded };
}, {
  query: t.Object({ counts: t.Optional(t.String()) }),
  detail: { tags: ['memory'], summary: 'The memory tiers in ladder order, and the views (Superseded switch); ?counts=true adds row counts' },
}));
