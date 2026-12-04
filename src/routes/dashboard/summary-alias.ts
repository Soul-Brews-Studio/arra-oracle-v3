import { handleDashboardSummary } from '../../server/dashboard.ts';
import { route } from '../route.ts';

export default route('GET /api/dashboard/summary', (app, path) => app.get(path, () => handleDashboardSummary(), {
  detail: {
    tags: ['dashboard'],
    menu: { group: 'hidden' },
    summary: 'Dashboard summary (alias)',
  },
}));
