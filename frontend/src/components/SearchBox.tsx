import { UI, useBase, useT, withBase } from '@ui-oracle/shared-ui';

/**
 * The search box on top of the Feed and of the Advanced home (Nat 2026-12-22: "Feed first, then Search; can the search box sit on top of the Feed?").
 * A plain GET form to the Search page (`/search?q=`), which reads `q` and runs it: works with or without the router.
 * Large (h-14, text-lg) like the Search page's own box (Nat 2026-12-22: "make the search box bigger; it gets used more").
 */
export function SearchBox() {
  const t = useT();
  const base = useBase();
  return (
    <form role="search" action={withBase(base, '/search')} method="get" className="mb-5 flex gap-2" data-feed-search data-search-box>
      <input type="search" name="q" required aria-label={t('feed.searchLabel')} placeholder={t('feed.searchPlaceholder')} className={`${UI.input} input-lg h-14 text-lg`} />
      <button type="submit" className={`${UI.btnPrimary} btn-lg h-14 px-8 text-base`}>{t('feed.searchButton')}</button>
    </form>
  );
}
