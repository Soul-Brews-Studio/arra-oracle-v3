import { t } from 'elysia';
import { sqlite } from '@/db/index.ts';
import { DOC_SORTS, tierDocs, type DocSort } from '@/tiers/queries.ts';
import { route } from '../route.ts';

const int = (v: string | undefined, fallback: number, max: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? Math.min(n, max) : fallback;
};

export default route('GET /api/tiers/:tier/docs', (app, path) => app.get(path, ({ params, query, set }) => {
  if (query.sort && !DOC_SORTS.includes(query.sort as DocSort)) { set.status = 400; return { error: `sort must be one of ${DOC_SORTS.join(', ')}` }; }
  return tierDocs(sqlite, params.tier, { limit: Math.max(1, int(query.limit, 50, 200)), offset: int(query.offset, 0, 1_000_000), q: query.q, sort: query.sort as DocSort | undefined });
}, {
  query: t.Object({ limit: t.Optional(t.String()), offset: t.Optional(t.String()), q: t.Optional(t.String()), sort: t.Optional(t.String()) }),
  detail: { tags: ['memory'], summary: 'Notes of one tier (or `superseded`, with chains), one row per source file; sort = newest | oldest | title | relevance' },
}));
