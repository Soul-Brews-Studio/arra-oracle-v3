import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, UI, useT } from '@ui-oracle/shared-ui';
import { announceTiersChanged, type Tier, type TierCounts, type TierDoc, type TiersClient } from '../../api/tiers';
import { TierDocCard } from './TierDocCard';
import { SORTS, SUPERSEDED, SUPERSEDED_COLOR, afterMove, countOf, mergeDocs, sortDocs, type DocSort } from './tiersModel';

const PAGE = 30;
const messageOf = (cause: unknown) => (cause instanceof Error ? cause.message : String(cause));

/** The cards of one tier (or the Superseded view): the list, its search, and the moves. */
function useTierDocs(client: TiersClient, view: string, q: string) {
  const [docs, setDocs] = useState<TierDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!view) return; // the tier list has not answered yet
    let live = true;
    client.docs(view, { limit: PAGE, q }).then(
      (page) => { if (live) { setDocs(page.docs); setTotal(page.total); setError(''); setLoaded(`${view}\0${q}`); } },
      (cause) => { if (live) { setDocs([]); setTotal(0); setError(messageOf(cause)); setLoaded(`${view}\0${q}`); } },
    );
    return () => { live = false; };
  }, [client, view, q]);

  const loadMore = useCallback(async () => {
    setMore(true);
    try {
      const page = await client.docs(view, { limit: PAGE, offset: docs.length, q });
      setDocs((shown) => mergeDocs(shown, page.docs));
      setTotal(page.total);
    } catch (cause) { setError(messageOf(cause)); } finally { setMore(false); }
  }, [client, view, q, docs.length]);

  // Loading is whatever list is on screen not being the one for this tier and search (no setState in the effect body).
  const loading = !view || loaded !== `${view}\0${q}`;
  return { docs, setDocs, total, setTotal, loading, more, error, setError, loadMore };
}


interface TierViewProps { client: TiersClient; tiers: Tier[]; counts: TierCounts | null; view: string }

/** One tier's header, search and cards. Mounted with key={view}, so another tier starts with a clean search, sort and note. */
export function TierView({ client, tiers, counts, view }: TierViewProps) {
  const t = useT();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [sort, setSort] = useState<DocSort>('newest');
  const [moving, setMoving] = useState('');
  const { docs, setDocs, total, setTotal, loading, more, error, setError, loadMore } = useTierDocs(client, view, q);

  useEffect(() => {
    const id = setTimeout(() => setQ(typed), 250);
    return () => clearTimeout(id);
  }, [typed]);

  const sortLabel = (key: DocSort) => (key === 'newest' ? t('tiers.sortNewest') : key === 'oldest' ? t('tiers.sortOldest') : t('tiers.sortTitle'));
  const shown = useMemo(() => sortDocs(docs, sort), [docs, sort]);
  const tier = tiers?.find((candidate) => candidate.key === view);
  const title = view === SUPERSEDED ? t('tiers.superseded') : tier?.label ?? view;
  const count = countOf(view, counts) ?? total;

  async function move(doc: TierDoc, to: Tier) {
    setMoving(doc.source_file);
    setError('');
    try {
      const result = await client.move(doc.source_file, to.key);
      setDocs((list) => afterMove(list, doc.source_file, to.key, view));
      if (view !== SUPERSEDED) setTotal((n) => Math.max(0, n - 1));
      const what = { title: doc.title || doc.source_file, tier: to.label };
      setNote(result.wrote === 'override' ? t('tiers.movedOverride', what) : t('tiers.movedFile', what));
      announceTiersChanged();
    } catch (cause) { setError(messageOf(cause)); } finally { setMoving(''); }
  }

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4" data-page-title>
        <div className="min-w-0">
          <h1 className="flex items-center gap-3 text-[26px] font-bold leading-tight text-text-primary md:text-[32px]">
            <span aria-hidden="true" className="inline-block size-3 rounded-full" style={{ background: tier?.color ?? SUPERSEDED_COLOR }} />
            {title}
          </h1>
          <p className="mt-2 text-base text-text-secondary">
            {view === SUPERSEDED ? t('tiers.supersededHint') : tier?.from.length ? t('tiers.autoFill', { from: tier.from.join(' · ') }) : t('tiers.noRule')}
            {' · '}{count === 1 ? t('tiers.note') : t('tiers.notes', { n: count.toLocaleString('en-US') })} · {t('tiers.onePerFile')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <input type="search" value={typed} onChange={(event) => setTyped(event.currentTarget.value)} className={`${UI.input} !w-72`}
            placeholder={t('tiers.search', { tier: title })} aria-label={t('tiers.search', { tier: title })} />
          <select value={sort} onChange={(event) => setSort(event.currentTarget.value as DocSort)} aria-label={t('tiers.sort')} className={`${UI.select} w-40 cursor-pointer`}>
            {SORTS.map((key) => <option key={key} value={key}>{sortLabel(key)}</option>)}
          </select>
          <Link to="/learn" className={`${UI.btn} no-underline`}>{t('tiers.addNote')}</Link>
        </div>
      </header>
      <p aria-live="polite" className={note ? 'mb-4 rounded-lg border border-border bg-bg-card px-4 py-2.5 font-mono text-xs text-text-secondary' : 'sr-only'}>{note}</p>
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{error}</p>}
      {loading ? <div className="py-12 text-center text-sm text-text-secondary">{t('common.loading')}</div>
        : shown.length === 0 && !error ? <EmptyState title={q ? t('tiers.noMatch', { tier: title }) : t('tiers.empty', { tier: title })} />
        : (
          <ul className="grid gap-4">
            {shown.map((doc) => <TierDocCard key={doc.source_file} doc={doc} tiers={tiers} view={view} busy={moving === doc.source_file} onMove={(to) => void move(doc, to)} />)}
          </ul>
        )}
      {!loading && docs.length < total && (
        <div className="mt-6 text-center">
          <button type="button" disabled={more} onClick={() => void loadMore()} className={`${UI.btn} cursor-pointer`}>
            {more ? t('common.loading') : t('tiers.more', { shown: docs.length, total })}
          </button>
        </div>
      )}
    </>
  );
}
