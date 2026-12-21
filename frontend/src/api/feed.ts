import { getSpace } from '@ui-oracle/shared-ui';
import { API_BASE, type Document } from './oracle';

/** Cards per request of the Knowledge Feed. */
export const FEED_PAGE = 20;

/** One tab of the filter row: its key, the `type` GET /api/list takes for it, and its label in both languages. */
export interface FeedTab { key: string; type: string; label?: { en: string; th: string } }
/** The tabs when GET /api/content-types does not answer: today's four. */
export const FEED_TYPES: readonly FeedTab[] = [
  { key: 'all', type: 'all' },
  { key: 'principles', type: 'principle' },
  { key: 'learnings', type: 'learning' },
  { key: 'retros', type: 'retro' },
];
export type FeedFilter = string;

/** The tab row from the content types (each type's `feed` setting): All first, then the types with `feed.tab`, by `feed.order`. */
export function tabsFromTypes(body: unknown): FeedTab[] {
  const types = Array.isArray((body as { types?: unknown })?.types) ? (body as { types: any[] }).types : null;
  if (!types) return [...FEED_TYPES];
  const tabs = types
    .filter((t) => t && typeof t.key === 'string' && t.enabled !== false && t.feed?.tab === true)
    .sort((a, b) => (Number(a.feed.order) || 100) - (Number(b.feed.order) || 100) || String(a.key).localeCompare(String(b.key)))
    .map((t): FeedTab => ({ key: t.key, type: t.key, label: t.feed.label ?? t.label }));
  return [FEED_TYPES[0], ...tabs];
}

export async function loadFeedTabs(): Promise<FeedTab[]> {
  try {
    const res = await fetch(`${API_BASE}/content-types`);
    return res.ok ? tabsFromTypes(await res.json()) : [...FEED_TYPES];
  } catch { return [...FEED_TYPES]; }
}

/**
 * One page of the feed: GET /api/list, newest first, one entry per file. The current Space rides as `?space=` and the
 * tenant as X-Oracle-Tenant (installTenantFetch), like every other page. Not cached: a feed that is an hour old is not a feed.
 */
export function feedUrl(type: FeedFilter, offset: number, limit = FEED_PAGE): string {
  // All = `feed`: every type except the ones whose content-type file says feed.all is false (a 54k-passage book stays out)
  const params = new URLSearchParams({ type: type === 'all' ? 'feed' : type, limit: String(limit), offset: String(offset) });
  if (getSpace() !== 'all') params.set('space', getSpace());
  return `${API_BASE}/list?${params}`;
}

export async function loadFeedPage(type: FeedFilter, offset: number, limit = FEED_PAGE): Promise<{ results: Document[]; total: number }> {
  const res = await fetch(feedUrl(type, offset, limit));
  if (!res.ok) throw new Error(`feed answered ${res.status}`);
  const body = await res.json();
  return { results: Array.isArray(body?.results) ? body.results : [], total: Number(body?.total) || 0 };
}
