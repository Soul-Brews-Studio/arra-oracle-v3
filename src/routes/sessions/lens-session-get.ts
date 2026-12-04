import { t } from 'elysia';
import { beatsForSession } from '../../sessions/query.ts';
import { route } from '../route.ts';
import { asBool, asNum, TZ_NOTE, UNAVAILABLE } from './model.ts';
import { summaryDetail } from './summaries.ts';

/** One session's turns, plus its summary if an AI has written one. */
export default route('GET /api/lens/sessions/:id', (app, path) => app.get(path, ({ params, query, set }) => {
  const result = beatsForSession(params.id, {
    limit: asNum(query.limit),
    offset: asNum(query.offset),
    includeTools: asBool(query.includeTools),
  });
  if (!result.available) {
    set.status = 503;
    return UNAVAILABLE;
  }
  return {
    available: true,
    sessionId: params.id,
    count: result.beats.length,
    turns: result.beats,
    summary: summaryDetail(params.id),
    note: TZ_NOTE,
  };
}, {
  query: t.Object({
    limit: t.Optional(t.String()),
    offset: t.Optional(t.String()),
    includeTools: t.Optional(t.String()),
  }),
}));
