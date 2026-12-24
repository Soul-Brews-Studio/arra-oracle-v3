import { useCallback, useEffect, useState } from 'react';
import { useT } from '@ui-oracle/shared-ui';
import { TierTimeoutError, type TierDoc, type TierDocsPage, type TierDocsQuery, type TierSort, type TiersClient } from '../../api/tiers';
import { mergeDocs } from './tiersModel';

export const PAGE = 30;
export const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** One page of a tier. The server finds a note by its file's name, which has dashes or underscores where a title has spaces: words that find nothing are asked for again as a name. */
export async function readDocs(client: TiersClient, view: string, query: TierDocsQuery & { q: string }): Promise<TierDocsPage> {
  let page = await client.docs(view, query);
  const words = query.q.trim().split(/\s+/);
  if (words.length > 1) for (const sign of ['-', '_']) if (page.total === 0) page = await client.docs(view, { ...query, q: words.join(sign) });
  return page;
}

/** The cards of one tier (or the Superseded view): the first page, "show more", and a reload after a save. */
export function useTierDocs(client: TiersClient, view: string, q: string, sort: TierSort) {
  const [docs, setDocs] = useState<TierDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [nonce, setNonce] = useState(0);
  const t = useT();
  // A read that timed out says so in the reader's language; the page offers a retry for any failed load.
  const failed = useCallback((cause: unknown) => (cause instanceof TierTimeoutError ? t('tiers.timeout', { seconds: cause.seconds }) : messageOf(cause)), [t]);

  useEffect(() => {
    let live = true;
    readDocs(client, view, { limit: PAGE, q, sort }).then(
      (page) => { if (live) { setDocs(page.docs); setTotal(page.total); setError(''); setLoaded(`${view}\0${q}\0${sort}`); } },
      (cause) => { if (live) { setDocs([]); setTotal(0); setError(failed(cause)); setLoaded(`${view}\0${q}\0${sort}`); } },
    );
    return () => { live = false; };
  }, [client, view, q, sort, nonce, failed]);

  const loadMore = useCallback(async () => {
    setMore(true);
    try {
      const page = await readDocs(client, view, { limit: PAGE, offset: docs.length, q, sort });
      setDocs((shown) => mergeDocs(shown, page.docs));
      setTotal(page.total);
    } catch (cause) { setError(failed(cause)); } finally { setMore(false); }
  }, [client, view, q, sort, docs.length, failed]);

  // Loading is the list on screen not being the one for this tier and search (so no setState in the effect body).
  const loading = loaded !== `${view}\0${q}\0${sort}`;
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  // After a failed load: back to the grey cards while the read runs again (reload keeps the list, for after a save).
  const retry = useCallback(() => { setError(''); setLoaded(''); setNonce((n) => n + 1); }, []);
  return { docs, setDocs, total, setTotal, loading, more, error, setError, loadMore, reload, retry };
}
