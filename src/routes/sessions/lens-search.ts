import { t } from 'elysia';
import { searchBeats } from '../../sessions/query.ts';
import { route } from '../route.ts';
import { asBool, asNum, TZ_NOTE, UNAVAILABLE } from './model.ts';

/** Keyword search. `includeTools` widens to tool parameters — commands and paths. */
export default route('GET /api/lens/search', (app, path) => app.get(path, ({ query, set }) => {
  const q = (query.q ?? '').trim();
  if (!q) {
    set.status = 400;
    return { error: 'Missing required query parameter: q' };
  }
  const result = searchBeats(q, {
    project: query.project,
    limit: asNum(query.limit),
    includeTools: asBool(query.includeTools),
  });
  if (!result.available) {
    set.status = 503;
    return UNAVAILABLE;
  }
  return {
    available: true,
    query: q,
    includeTools: asBool(query.includeTools),
    count: result.beats.length,
    hits: result.beats,
    note: TZ_NOTE,
  };
}, {
  query: t.Object({
    q: t.Optional(t.String()),
    project: t.Optional(t.String()),
    limit: t.Optional(t.String()),
    includeTools: t.Optional(t.String()),
  }),
}));
