import { handleDashboardGrowth } from '../../server/dashboard.ts';
import { GrowthQuery, normalizeGrowthPeriod } from './model.ts';
import { route } from '../route.ts';

export default route('GET /api/dashboard/growth', (app, path) => app.get(path, ({ query }) => {
  return handleDashboardGrowth(normalizeGrowthPeriod(query.period));
}, {
  query: GrowthQuery,
  detail: {
    tags: ['dashboard'],
    menu: { group: 'hidden' },
    summary: 'Growth over a period',
  },
}));
