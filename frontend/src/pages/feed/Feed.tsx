import { useEffect, useRef, useState } from 'react';
import { FEED_TYPES, loadFeedPage, loadFeedTabs, type FeedFilter, type FeedTab } from '../../api/feed';
import type { Document } from '../../api/oracle';
import { FeedView } from './FeedView';
import { appendPage, nextRequest, type FeedState } from './feed-model';

/** Route /feed: the Knowledge Feed. The filter and the pages are asked of GET /api/list (api/feed.ts); the Space switcher reloads the page, so the feed is read again under the new Space. */
export function Feed() {
  const [state, setState] = useState<FeedState>({ type: 'all', items: [], total: 0 });
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [tabs, setTabs] = useState<readonly FeedTab[]>(FEED_TYPES);
  const latest = useRef(0);   // an answer for an earlier filter must not replace a later one

  async function run(request: { type: FeedFilter; offset: number }) {
    const mine = ++latest.current;
    const more = request.offset > 0;
    if (more) setLoadingMore(true); else setStatus('loading');
    try {
      const page = await loadFeedPage(request.type, request.offset);
      if (mine !== latest.current) return;
      setState((s) => ({ type: request.type, total: page.total, items: more ? appendPage(s.items, page.results) : appendPage([], page.results as Document[]) }));
      setStatus('ready');
    } catch {
      if (mine !== latest.current) return;
      if (!more) { setState({ type: request.type, items: [], total: 0 }); setStatus('error'); }
    } finally {
      if (mine === latest.current) setLoadingMore(false);
    }
  }

  useEffect(() => { void run({ type: 'all', offset: 0 }); void loadFeedTabs().then(setTabs); }, []);

  const act = (action: Parameters<typeof nextRequest>[1]) => { const request = nextRequest(state, action); if (request) void run(request); };
  return <FeedView {...state} tabs={tabs} status={status} loadingMore={loadingMore} onPick={(type) => act({ kind: 'pick', type })} onMore={() => act({ kind: 'more' })} />;
}
