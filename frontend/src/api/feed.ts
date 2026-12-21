import { getSpace } from '@ui-oracle/shared-ui';
import { API_BASE, type Document } from './oracle';

/** Cards per request of the Knowledge Feed. */
export const FEED_PAGE = 20;

/** The filter row: its key, and the `type` GET /api/list takes for it. */
export const FEED_TYPES = [
  { key: 'all', type: 'all' },
  { key: 'principles', type: 'principle' },
  { key: 'learnings', type: 'learning' },
  { key: 'retros', type: 'retro' },
] as const;
export type FeedFilter = (typeof FEED_TYPES)[number]['type'];

/**
 * One page of the feed: GET /api/list, newest first, one entry per file. The current Space rides as `?space=` and the
 * tenant as X-Oracle-Tenant (installTenantFetch), like every other page. Not cached: a feed that is an hour old is not a feed.
 */
export function feedUrl(type: FeedFilter, offset: number, limit = FEED_PAGE): string {
  const params = new URLSearchParams({ type, limit: String(limit), offset: String(offset) });
  if (getSpace() !== 'all') params.set('space', getSpace());
  return `${API_BASE}/list?${params}`;
}

export async function loadFeedPage(type: FeedFilter, offset: number, limit = FEED_PAGE): Promise<{ results: Document[]; total: number }> {
  const res = await fetch(feedUrl(type, offset, limit));
  if (!res.ok) throw new Error(`feed answered ${res.status}`);
  const body = await res.json();
  return { results: Array.isArray(body?.results) ? body.results : [], total: Number(body?.total) || 0 };
}
