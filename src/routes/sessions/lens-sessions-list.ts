import { t } from 'elysia';
import { listSessions } from '../../sessions/query.ts';
import { route } from '../route.ts';
import { asNum, TZ_NOTE, UNAVAILABLE } from './model.ts';
import { summaryStates } from './summaries.ts';

/** Sessions, newest first, each tagged with its summary state. */
export default route('GET /api/lens/sessions', (app, path) => app.get(path, ({ query, set }) => {
  const result = listSessions({
    project: query.project,
    since: query.since,
    limit: asNum(query.limit),
  });
  if (!result.available) {
    set.status = 503;
    return UNAVAILABLE;
  }
  const states = summaryStates(result.sessions.map((s) => s.id));
  const sessions = result.sessions.map((s) => ({ ...s, summary: states.get(s.id) ?? null }));
  return {
    available: true,
    count: sessions.length,
    summarized: sessions.filter((s) => s.summary).length,
    sessions,
    note: TZ_NOTE,
  };
}, {
  query: t.Object({
    project: t.Optional(t.String()),
    since: t.Optional(t.String()),
    limit: t.Optional(t.String()),
  }),
}));
