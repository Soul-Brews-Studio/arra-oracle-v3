import { useCallback, useEffect, useState } from 'react';
import type { TierDoc, TierSort, TiersClient } from '../../api/tiers';
import { mergeDocs } from './tiersModel';

export const PAGE = 30;
export const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The cards of one tier (or the Superseded view): the first page, "show more", and a reload after a save. */
export function useTierDocs(client: TiersClient, view: string, q: string, sort: TierSort) {
  const [docs, setDocs] = useState<TierDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    client.docs(view, { limit: PAGE, q, sort }).then(
      (page) => { if (live) { setDocs(page.docs); setTotal(page.total); setError(''); setLoaded(`${view}\0${q}\0${sort}`); } },
      (cause) => { if (live) { setDocs([]); setTotal(0); setError(messageOf(cause)); setLoaded(`${view}\0${q}\0${sort}`); } },
    );
    return () => { live = false; };
  }, [client, view, q, sort, nonce]);

  const loadMore = useCallback(async () => {
    setMore(true);
    try {
      const page = await client.docs(view, { limit: PAGE, offset: docs.length, q, sort });
      setDocs((shown) => mergeDocs(shown, page.docs));
      setTotal(page.total);
    } catch (cause) { setError(messageOf(cause)); } finally { setMore(false); }
  }, [client, view, q, sort, docs.length]);

  // Loading is the list on screen not being the one for this tier and search (so no setState in the effect body).
  const loading = loaded !== `${view}\0${q}\0${sort}`;
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { docs, setDocs, total, setTotal, loading, more, error, setError, loadMore, reload };
}
