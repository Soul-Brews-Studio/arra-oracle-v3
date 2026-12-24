import { EmptyState, PageHeader, PageShell, PillRow, pillClass, UI, useLocale, useT } from '@ui-oracle/shared-ui';
import { SearchBox } from '../../components/SearchBox';
import { FEED_TYPES, type FeedFilter, type FeedTab } from '../../api/feed';
import type { TFunction } from '@ui-oracle/shared-ui';
import type { Document } from '../../api/oracle';
import { LogCard } from '../../components/LogCard';

export interface FeedViewProps {
  type: FeedFilter;
  items: Document[];
  total: number;
  status: 'loading' | 'ready' | 'error';
  loadingMore: boolean;
  /** The tab row (from the content types); the four classic tabs when not given. */
  tabs?: readonly FeedTab[];
  onPick: (type: FeedFilter) => void;
  onMore: () => void;
}

// literal keys, so the translation check can read them
const typeLabel = (t: TFunction, locale: string, tab: FeedTab) => {
  const { key } = tab;
  if (!['all', 'principles', 'learnings', 'retros'].includes(key) && tab.label) return locale.startsWith('th') ? tab.label.th : tab.label.en;
  return key === 'all' ? t('feed.type.all') : key === 'principles' ? t('feed.type.principles') : key === 'learnings' ? t('feed.type.learnings') : t('feed.type.retros');
};

/** The Knowledge Feed (the classic Studio's): a reading column, one filter row, cards newest first, Load more. Drawn from props only. */
export function FeedView({ type, items, total, status, loadingMore, tabs = FEED_TYPES, onPick, onMore }: FeedViewProps) {
  const t = useT();
  const locale = useLocale();
  return (
    <PageShell width="reading">
      <PageHeader title={t('feed.title')} subtitle={t('feed.subtitle')} />
      <SearchBox />
      <PillRow label={t('feed.filter')} className="mb-6">
        {tabs.map((f) => (
          <button key={f.key} type="button" role="tab" aria-selected={type === f.type} data-feed-filter={f.type} className={pillClass(type === f.type)} onClick={() => onPick(f.type)}>
            {typeLabel(t, locale, f)}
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
