import { useEffect, useState } from 'react';
import { AppHeader, AppLink as Link, ThemeToggle, UI, safeStorage, useStudioMode, useT } from '@ui-oracle/shared-ui';
import { useAuth } from '../contexts/AuthContext';
import { ModePill } from './ModePill';
import { liveSocket, ping } from '../api/oracle';
import menuConfig from '../../menu.json';

/** Studio-specific extras: session duration, search/learning counters, settings link, the light/dark toggle (header only: the
 * sidebar puts it top right instead, `theme={false}`), logout. Oracle mode keeps logout only: the counters and the settings
 * link are Advanced. The small Oracle | Advanced switch (ModePill) sits at the top again (Nat 2026-12-21); the sidebar
 * layout puts it in the top-right corner instead (`modePill={false}` in its footer). */
export function StudioExtras({ theme = true, modePill = true }: { theme?: boolean; modePill?: boolean } = {}) {
  const t = useT();
  const [mode] = useStudioMode();
  const advanced = mode === 'advanced';
  const { isAuthenticated, authEnabled, logout } = useAuth();
  const [stats, setStats] = useState({ searches: 0, learnings: 0 });
  const [sessionStart] = useState(() => {
    const stored = safeStorage.getItem('oracle_session_start');
    if (stored) return parseInt(stored);
    const now = Date.now();
    safeStorage.setItem('oracle_session_start', String(now));
    return now;
  });

  useEffect(() => {
    const loadStats = async () => {
      // over the ping socket, not a fetch (Nat 2026-12-07: "ping + stat go ws"); no answer keeps the last counts
      const data = await liveSocket()?.stats(sessionStart);
      if (data) setStats({ searches: data.searches, learnings: data.learnings });
    };
    loadStats();
    const id = setInterval(loadStats, 30000);
    return () => clearInterval(id);
  }, [sessionStart]);

  const mins = Math.floor((Date.now() - sessionStart) / 60000);
  const duration = mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${mins % 60}m`;

  return (
    <>
      {advanced && <>
      <span className="text-text-muted">{duration}</span>
      <span className="text-text-muted">{stats.searches}s</span>
      <span className="text-text-muted">{stats.learnings}l</span>
      <span className="w-px h-3 bg-border mx-1" />
      <Link
        to="/settings"
        className="p-1.5 rounded-md text-text-muted hover:text-accent hover:bg-bg-card transition-all duration-150"
        title={t('header.settings')}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </Link>
      </>}
      {/* after the Advanced-only items, so they grow to its left and it never moves (only the theme button follows) */}
      {modePill && <ModePill />}
      {theme && <ThemeToggle />}
      {authEnabled && isAuthenticated && (
        <button
          onClick={logout}
          className={`${UI.btnGhost} btn-square hover:bg-red-500/10 hover:text-red-500`}
          title={t('header.signOut')}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      )}
    </>
  );
}

/**
 * Studio bundle header — composes the shared AppHeader with studio-specific
 * extras (session stats, settings, auth logout). Cross-origin routing
 * (including the studio→vector bounce for playground/compare) lives in the
 * unified resolver in shared-ui.
 */
export function Header() {
  return (
    <AppHeader
      sections
      ping={ping}
      topRowExtras={<StudioExtras />}
      menuConfig={menuConfig}
    />
  );
}
