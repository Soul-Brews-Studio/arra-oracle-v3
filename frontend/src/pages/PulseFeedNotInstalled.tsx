/** What Pulse shows when `GET /api/feed/` is a 404: the feed is the plugin `feed`, and this server does not have it. */
export function FeedNotInstalled() {
  return (
    <div className="text-center text-white/40 py-12 font-mono text-sm">
      The feed plugin is not installed, so there is no activity to show.
      <div className="mt-2 text-white/20">maw plugin install Soul-Brews-Studio/arra-feed</div>
    </div>
  );
}
