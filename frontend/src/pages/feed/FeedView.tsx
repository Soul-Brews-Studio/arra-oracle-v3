import { EmptyState, PageHeader, PageShell, PillRow, pillClass, UI, useT } from '@ui-oracle/shared-ui';
import { FEED_TYPES, type FeedFilter } from '../../api/feed';
import type { TFunction } from '@ui-oracle/shared-ui';
import type { Document } from '../../api/oracle';
import { LogCard } from '../../components/LogCard';

export interface FeedViewProps {
  type: FeedFilter;
  items: Document[];
  total: number;
  status: 'loading' | 'ready' | 'error';
  loadingMore: boolean;
  onPick: (type: FeedFilter) => void;
  onMore: () => void;
}

// literal keys, so the translation check can read them
const typeLabel = (t: TFunction, key: (typeof FEED_TYPES)[number]['key']) =>
  key === 'all' ? t('feed.type.all') : key === 'principles' ? t('feed.type.principles') : key === 'learnings' ? t('feed.type.learnings') : t('feed.type.retros');

/** The Knowledge Feed (the classic Studio's): a reading column, one filter row, cards newest first, Load more. Drawn from props only. */
export function FeedView({ type, items, total, status, loadingMore, onPick, onMore }: FeedViewProps) {
  const t = useT();
  return (
    <PageShell width="reading">
      <PageHeader title={t('feed.title')} subtitle={t('feed.subtitle')} />
      <PillRow label={t('feed.filter')} className="mb-6">
        {FEED_TYPES.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={type === f.type} data-feed-filter={f.type} className={pillClass(type === f.type)} onClick={() => onPick(f.type)}>
            {typeLabel(t, f.key)}
          </button>
        ))}
      </PillRow>
      {status === 'loading' && <div className="py-12 text-center text-text-muted">{t('common.loading')}</div>}
      {status === 'error' && <EmptyState title={t('feed.error')} />}
      {status === 'ready' && items.length === 0 && <EmptyState title={t('feed.empty')} />}
      {items.map((doc) => <LogCard key={doc.id} doc={doc} feed />)}
      {status === 'ready' && items.length < total && (
        <div className="py-4 text-center">
          <button type="button" className={UI.btn} disabled={loadingMore} onClick={onMore}>
            {loadingMore ? t('common.loading') : t('feed.more')}
          </button>
        </div>
      )}
    </PageShell>
  );
}
