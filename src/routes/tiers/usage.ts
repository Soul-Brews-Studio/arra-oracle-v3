import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { tierUsage } from '@/tiers/usage.ts';
import { route } from '../route.ts';

export default route('GET /api/tiers/usage', (app, path) => app.get(path, ({ query }) => {
  const days = Math.min(Math.max(Number(query.days) || 30, 1), 365);
  const minutes = Math.min(Math.max(Number(query.window_minutes) || 30, 1), 1440);
  return tierUsage(sqlite, days, minutes * 60_000);
}, {
  query: t.Object({ days: t.Optional(t.String()), window_minutes: t.Optional(t.String()) }),
  detail: { tags: ['memory'], summary: 'Per tier: notes search returned, how many were then read (used) and how many were noise' },
}));
