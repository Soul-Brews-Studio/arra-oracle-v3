import { UI, useBase, useT, withBase } from '@ui-oracle/shared-ui';

/**
 * The search box on top of the Feed and of the Advanced home (Nat 2026-12-22: "Feed first, then Search; can the search box sit on top of the Feed?").
 * A plain GET form to the Search page (`/search?q=`), which reads `q` and runs it: works with or without the router.
 */
export function SearchBox() {
  const t = useT();
  const base = useBase();
  return (
    <form role="search" action={withBase(base, '/search')} method="get" className="mb-5 flex gap-2" data-feed-search data-search-box>
      <input type="search" name="q" required aria-label={t('feed.searchLabel')} placeholder={t('feed.searchPlaceholder')} className={`${UI.input} input-md`} />
      <button type="submit" className={`${UI.btnPrimary} btn-md`}>{t('feed.searchButton')}</button>
    </form>
  );
}
