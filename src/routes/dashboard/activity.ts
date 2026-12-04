import { handleDashboardActivity } from '../../server/dashboard.ts';
import { ActivityQuery, normalizeActivityDays } from './model.ts';
import { route } from '../route.ts';

export default route('GET /api/dashboard/activity', (app, path) => app.get(path, ({ query }) => {
  return handleDashboardActivity(normalizeActivityDays(query.days));
}, {
  query: ActivityQuery,
  detail: {
    tags: ['dashboard'],
    menu: { group: 'hidden' },
    summary: 'Activity counts over N days',
  },
}));
