import type { Document } from '../../api/oracle';
import type { FeedFilter } from '../../api/feed';

export interface FeedState { type: FeedFilter; items: Document[]; total: number }

/**
 * What the page asks for next. Picking a filter starts that type over at the top; "Load more" asks for the entries after the
 * ones already drawn, and nothing once they are all drawn. null = no request.
 */
export function nextRequest(state: FeedState, action: { kind: 'pick'; type: FeedFilter } | { kind: 'more' }): { type: FeedFilter; offset: number } | null {
  if (action.kind === 'pick') return { type: action.type, offset: 0 };
  return state.items.length < state.total ? { type: state.type, offset: state.items.length } : null;
}

/** A page of answers appended to what is drawn; an entry that came twice (the feed moved while reading) is drawn once. */
export function appendPage(items: Document[], page: Document[]): Document[] {
  const seen = new Set(items.map((doc) => doc.id));
  return [...items, ...page.filter((doc) => !seen.has(doc.id))];
}
