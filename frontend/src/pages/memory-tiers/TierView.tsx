import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { UI, askConfirm, useT } from '@ui-oracle/shared-ui';
import { learnClient, type LearnClient } from '../../api/learn';
import { announceTiersChanged, type Tier, type TierCounts, type TierDoc, type TiersClient } from '../../api/tiers';
import { NotePanel } from './NotePanel';
import { TierDocCard } from './TierDocCard';
import { TierHeader } from './TierHeader';
import { EmptyTier, SkeletonCards } from './TierStates';
import { messageOf, useTierDocs } from './useTierDocs';
import { ARCHIVE, SUPERSEDED, SUPERSEDED_COLOR, afterMove, countOf, effectiveSort, sortOptions, type DocSort } from './tiersModel';

interface TierViewProps { client: TiersClient; learn?: LearnClient; tiers: Tier[]; counts: TierCounts | null; view: string; humanMove: boolean; tabs?: ReactNode }

/** One tier's header, then the page's tier tabs (`tabs`), search and cards. Mounted with key={view}, so another tier starts with a clean search, sort and note. */
export function TierView({ client, learn = learnClient, tiers, counts, view, humanMove, tabs }: TierViewProps) {
  const t = useT();
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const [sort, setSort] = useState<DocSort>('newest');
  const [moving, setMoving] = useState('');
  const tier = tiers.find((candidate) => candidate.key === view);
  const shelf = view !== SUPERSEDED && view !== ARCHIVE; // Archive and Superseded only hold notes
  const plain = shelf && !tier?.agents_only; // a shelf people may write on from here
  const [params, setParams] = useSearchParams();
  // /learn redirects to ?tier=learning&new=1: the panel opens at once, and the flag is dropped so a reload does not reopen it.
  const [panel, setPanel] = useState<{ editId: string | null } | null>(plain && params.get('new') === '1' ? { editId: null } : null);
  const activeSort = effectiveSort(sort, q !== '');
  const { docs, setDocs, total, setTotal, loading, more, error, setError, loadMore, reload, retry } = useTierDocs(client, view, q, activeSort);

  useEffect(() => {
    if (!params.has('new')) return;
    const next = new URLSearchParams(params);
    next.delete('new');
    setParams(next, { replace: true });
  }, [params, setParams]);

  useEffect(() => {
    const id = setTimeout(() => setQ(typed), 250);
    return () => clearTimeout(id);
  }, [typed]);

  const sortLabel = (key: DocSort) => (key === 'newest' ? t('tiers.sortNewest') : key === 'oldest' ? t('tiers.sortOldest') : key === 'title' ? t('tiers.sortTitle') : t('tiers.sortRelevance'));
  const title = view === SUPERSEDED ? t('tiers.superseded') : tier?.label ?? view;
  const count = countOf(view, counts) ?? total;

  async function move(doc: TierDoc, to: string, say: string) {
    setMoving(doc.source_file);
    setError('');
    try {
      const result = await client.move(doc.source_file, to);
      setDocs((list) => afterMove(list, doc.source_file, to, view));
      if (view !== SUPERSEDED) setTotal((n) => Math.max(0, n - 1));
      const what = { title: doc.title || doc.source_file, tier: tiers.find((c) => c.key === to)?.label ?? to };
      setNote(result.wrote === 'override' ? t('tiers.movedOverride', what) : say === 'archive' ? t('tiers.archivedFile', what) : t('tiers.movedFile', what));
      announceTiersChanged();
    } catch (cause) { setError(messageOf(cause)); } finally { setMoving(''); }
  }

  /** Delete is a soft delete: the note moves to Archive (POST /api/tiers/move) and Restore on the Archive tab undoes it. */
  async function remove(doc: TierDoc) {
    const ok = await askConfirm({ title: t('tiers.deleteTitle'), body: t('tiers.deleteBody'), confirm: t('tiers.delete'), danger: true });
    if (ok) await move(doc, ARCHIVE, 'archive');
  }

  const subtitle = (
    <>
      {view === SUPERSEDED ? t('tiers.supersededHint') : view === ARCHIVE ? t('tiers.archiveHint') : tier?.from.length ? t('tiers.autoFill', { from: tier.from.join(' · ') }) : t('tiers.noRule')}
      {' · '}{count === 1 ? t('tiers.note') : t('tiers.notes', { n: count.toLocaleString('en-US') })} · {t('tiers.onePerFile')}
    </>
  );
  const emptyList = !loading && docs.length === 0 && !error;
  return (
    <>
      <TierHeader title={title} color={tier?.color ?? SUPERSEDED_COLOR} subtitle={subtitle}>
        <input type="search" value={typed} onChange={(event) => setTyped(event.currentTarget.value)} className={`${UI.input} !w-72`}
          placeholder={t('tiers.search', { tier: title })} aria-label={t('tiers.search', { tier: title })} />
        <select value={activeSort} onChange={(event) => setSort(event.currentTarget.value as DocSort)} aria-label={t('tiers.sort')} className={`${UI.select} w-40 cursor-pointer`}>
          {sortOptions(q !== '').map((key) => <option key={key} value={key}>{sortLabel(key)}</option>)}
        </select>
        {plain && <button type="button" className={`${UI.btnPrimary} cursor-pointer`} onClick={() => setPanel({ editId: null })}>{t('tiers.newNote')}</button>}
        {shelf && tier?.agents_only && (
          <span className="rounded-lg border border-dashed border-border px-3 py-1.5 text-sm text-text-secondary">
            {t('tiers.agentsOnly')} · <Link to="/settings/tiers" className="text-accent hover:underline">{t('tiers.allowNew')}</Link>
          </span>
        )}
      </TierHeader>
      {tabs}
      <p aria-live="polite" className={note ? 'mb-4 rounded-lg border border-border bg-bg-card px-4 py-2.5 font-mono text-xs text-text-secondary' : 'sr-only'}>{note}</p>
      {error && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">
          <span>{error}</span>
          <button type="button" onClick={retry} className={`${UI.btn} cursor-pointer`}>{t('tiers.retry')}</button>
        </div>
      )}
      {loading ? <SkeletonCards />
        : emptyList ? <EmptyTier title={title} tierKey={view} searching={q !== ''} onNew={plain ? () => setPanel({ editId: null }) : undefined} />
        : (
          <ul className="grid gap-4">
            {docs.map((doc) => (
              <TierDocCard key={doc.source_file} doc={doc} tiers={tiers} view={view} busy={moving === doc.source_file}
                onMove={(to) => void move(doc, to.key, 'move')} onDelete={() => void remove(doc)} canMove={humanMove}
                onRestore={(to) => void move(doc, to, 'move')} onEdit={() => setPanel({ editId: doc.id })} />
            ))}
          </ul>
        )}
      {!loading && docs.length < total && (
        <div className="mt-6 text-center">
          <button type="button" disabled={more} onClick={() => void loadMore()} className={`${UI.btn} cursor-pointer`}>
            {more ? t('common.loading') : t('tiers.more', { shown: docs.length, total })}
          </button>
        </div>
      )}
      {panel && (
        <NotePanel client={learn} tiers={tiers} tier={shelf ? view : 'learning'} editId={panel.editId} onClose={() => setPanel(null)}
          onSaved={() => { setPanel(null); reload(); announceTiersChanged(); }} />
      )}
    </>
  );
}
