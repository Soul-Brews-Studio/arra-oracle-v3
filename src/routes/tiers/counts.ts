import { getSetting, sqlite } from '@/db/index.ts';
import { tierCounts } from '@/tiers/queries.ts';
import { loadTiers } from '@/tiers/store.ts';
import { route } from '../route.ts';

export default route('GET /api/tiers/counts', (app, path) => app.get(path, () => (
  tierCounts(sqlite, loadTiers(getSetting).map((tier) => tier.key))
), {
  detail: { tags: ['memory'], summary: 'Rows per tier and in the Superseded view (counts sum to the document count)' },
}));
