import { AppLink, useT } from '@ui-oracle/shared-ui';

/** What Pulse shows when `GET /api/feed/` is a 404: the feed is the plugin `feed`, and this server does not have it. */
export function FeedNotInstalled() {
  const t = useT();
  return (
    <div className="text-center text-white/40 py-12 font-mono text-sm">
      {t('state.feedMissing')}
      <div className="mt-2"><AppLink to="/plugins" className="underline">{t('state.feedInstall')}</AppLink></div>
      <div className="mt-2 text-white/20">maw plugin install Soul-Brews-Studio/arra-feed</div>
    </div>
  );
}
