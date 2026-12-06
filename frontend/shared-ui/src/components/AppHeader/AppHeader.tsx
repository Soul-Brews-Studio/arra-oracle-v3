import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { hostLabel, isStudioHost, isVectorHost, selfServedOrigin } from '../../host';
import { Brand } from './Brand';
import { VersionChip } from './VersionChip';
import { BackendChip } from './BackendChip';
import { HostPicker } from './HostPicker';
import { MainNav } from './MainNav';
import { ToolsDropdown } from './ToolsDropdown';
import { useBackendVersion, useMenu } from './use-menu';
import type { CrossOriginResolver, NavItem, NavSet } from './nav-types';
import { buildNavSet } from './nav-types';
import bakedMenu from '../../baked-menu';
import { reorderNavSet, type MenuConfig } from './reorder';
import { SubNav } from '../SubNav';
import { keepInApp, leavesSelfServedApp } from './external';
import { SectionLinks, SectionSubnav } from '../SectionNav';
import { SpaceSwitcher } from './SpaceSwitcher';
import { PAGE_COLUMN } from '../../tokens';

const DEFAULT_NAV: NavSet = {
  main: [
    { path: '/', label: 'Overview', studio: 'studio.buildwithoracle.com' },
    { path: '/search', label: 'Search', studio: 'studio.buildwithoracle.com' },
    {
      path: '#',
      label: 'Memory',
      children: [
        { path: '/map', label: 'Map' },
        { path: '/', label: 'Forum', studio: 'forum.buildwithoracle.com' },
        { path: '/activity?tab=searches', label: 'Activity' },
        { path: '/traces', label: 'Traces' },
      ],
    },
    {
      path: '/',
      label: 'Canvas',
      studio: 'canvas.buildwithoracle.com',
      children: [
        { path: '/', label: 'Map', studio: 'canvas.buildwithoracle.com', query: { plugin: 'map' } },
        { path: '/', label: 'Planets', studio: 'canvas.buildwithoracle.com', query: { plugin: 'planets' } },
        { path: '/', label: 'Wave', studio: 'canvas.buildwithoracle.com', query: { plugin: 'wave' } },
        { path: '/', label: 'Cube', studio: 'canvas.buildwithoracle.com', query: { plugin: 'cube' } },
        { path: '/', label: 'Torus', studio: 'canvas.buildwithoracle.com', query: { plugin: 'torus' } },
        { path: '/', label: 'Galaxy', studio: 'canvas.buildwithoracle.com', query: { plugin: 'galaxy' } },
        { path: '/', label: 'Solar', studio: 'canvas.buildwithoracle.com', query: { plugin: 'solar' } },
        { path: '/', label: 'Graph 3D', studio: 'canvas.buildwithoracle.com', query: { plugin: 'graph3d' } },
        { path: '/', label: 'Map 3D', studio: 'canvas.buildwithoracle.com', query: { plugin: 'map3d' } },
      ],
    },
    { path: '/', label: 'Feed', studio: 'feed.buildwithoracle.com' },
  ],
  tools: [
    { path: '/', label: 'Schedule', studio: 'schedule.buildwithoracle.com' },
    { path: '/pulse', label: 'Pulse' },
    { path: '/sessions', label: 'Sessions' },
    { path: '/plugins', label: 'Plugins' },
    { path: '/', label: 'Vector Playground', studio: 'vector.buildwithoracle.com' },
    { path: '/compare', label: 'Compare' },
    { path: '/evolution', label: 'Evolution' },
  ],
};

const STUDIO_ORIGIN = 'https://studio.buildwithoracle.com';
const VECTOR_ORIGIN = 'https://vector.buildwithoracle.com';

function appendQuery(base: string, query: Record<string, string> | undefined): string {
  if (!query) return base;
  const entries = Object.entries(query);
  if (entries.length === 0) return base;
  const sep = base.includes('?') ? '&' : '?';
  const qs = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');
  return `${base}${sep}${qs}`;
}

// Studio → vector for the playground/compare paths. Kept as a small helper so
// app overrides can reuse the same detection logic.
export function isVectorPath(path: string): boolean {
  const clean = path.split('?')[0];
  return (
    clean === '/playground' ||
    clean.startsWith('/playground/') ||
    clean === '/compare' ||
    clean.startsWith('/compare/')
  );
}

function buildHref(origin: string, item: NavItem, currentHost: string): string {
  const withHost = appendQuery(`${origin}${item.path}`, { host: currentHost });
  return appendQuery(withHost, item.query);
}

interface AppHeaderProps {
  /** Brand text — default "ARRA Oracle 🔮". */
  brandLabel?: ReactNode;
  /** Backend reachability probe for the live/demo chip. */
  ping: () => Promise<boolean>;
  /** Extra content rendered on the top-row right side (e.g. session stats, logout). */
  topRowExtras?: ReactNode;
  /** Fallback nav used until /api/menu responds. Defaults to the standard Oracle menu. */
  fallbackNav?: NavSet;
  /** Override cross-origin logic. Default: vector.* → studio.* for non-playground paths. */
  crossOriginHref?: CrossOriginResolver;
  /** Hide the "Tools ▾" dropdown. */
  hideToolsDropdown?: boolean;
  /** Per-app label ordering for main/tools. Unknown labels are ignored. */
  menuConfig?: MenuConfig;
  /** Combined single-origin bundle mode. Opt-in; default false = current behavior. */
  combinedMode?: boolean;
  /** In-app href resolver for combined bundles. When provided, nav renders an
   *  in-app <Link> to inAppHref(item) instead of <Link to={item.path}>. Opt-in. */
  inAppHref?: (item: NavItem) => string;
  /** The seven-section top bar (sections.ts) instead of the menu-driven nav + Tools dropdown. */
  sections?: boolean;
}

// Unified cross-origin resolver — preserves BOTH `item.path` and `item.query`
// on every bounce. Previously the studio and shared-ui variants disagreed
// (one dropped query, the other forced '/'), so an item with both path and
// query (e.g. Canvas plugin=galaxy at /) lost data in one direction or the
// other. Every branch here routes through `buildHref`, which adds ?host=
// first and then merges `item.query`.
function defaultCrossOriginHref(item: NavItem): string | null {
  const currentHost = hostLabel().replace(' (default)', '');

  if (selfServedOrigin()) {
    return leavesSelfServedApp(item) ? buildHref(`https://${item.studio}`, item, currentHost) : null;
  }

  if (item.studio) {
    if (typeof window !== 'undefined' && window.location.hostname === item.studio) {
      return null;
    }
    return buildHref(`https://${item.studio}`, item, currentHost);
  }

  if (isStudioHost() && isVectorPath(item.path)) {
    return buildHref(VECTOR_ORIGIN, item, currentHost);
  }

  if (isVectorHost()) {
    const clean = item.path.split('?')[0];
    const isPlayground = clean === '/' || clean === '/playground';
    if (isPlayground) return null;
    return buildHref(STUDIO_ORIGIN, item, currentHost);
  }

  if (!isStudioHost()) {
    return buildHref(STUDIO_ORIGIN, item, currentHost);
  }

  return null;
}

/**
 * Default composed header: Brand + VersionChip + HostPicker + BackendChip,
 * then a MainNav row with optional ToolsDropdown. Apps can still compose their
 * own header out of the primitives if they need something bespoke.
 */
// If baked-menu.ts has been populated (via `bun run sync:menu:*`), use it as the
// hard default — skipping the /api/menu runtime fetch entirely. Gives deterministic
// build-time menu content. Null baked = normal DEFAULT_NAV + /api/menu flow.
const BAKED_NAV: NavSet | null = bakedMenu ? buildNavSet(bakedMenu.items) : null;

export function AppHeader({
  brandLabel,
  ping,
  topRowExtras,
  fallbackNav = BAKED_NAV ?? DEFAULT_NAV,
  crossOriginHref = defaultCrossOriginHref,
  hideToolsDropdown = false,
  menuConfig,
  combinedMode = false,
  inAppHref,
  sections = false,
}: AppHeaderProps) {
  const { nav, loaded } = useMenu(fallbackNav, { skipFetch: BAKED_NAV !== null });
  const reorderedNav = useMemo(() => {
    const r = reorderNavSet(nav, menuConfig);
    return { ...r, main: keepInApp(r.main), tools: keepInApp(r.tools) };
  }, [nav, menuConfig]);
  // Phones: the extras fold behind one Menu button; the section row scrolls sideways. Closes on navigation.
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMenuOpen(false), [pathname]);
  const backendVersion = useBackendVersion();

  return (
    <header
      className="group/hdr sticky top-0 z-50 backdrop-blur-xl"
      style={{
        background: 'rgba(10, 10, 15, 0.7)',
        borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
        boxShadow: '0 1px 0 rgba(255,255,255,0.04) inset',
      }}
    >
      <div
        aria-hidden="true"
        className="absolute top-0 inset-x-0 h-px opacity-60 pointer-events-none"
        style={{
          background:
            'linear-gradient(to right, transparent 0%, rgba(125,180,255,0.25) 20%, rgba(180,125,255,0.30) 50%, rgba(125,255,220,0.25) 80%, transparent 100%)',
        }}
      />
      <div className={`${PAGE_COLUMN} flex justify-between items-center gap-4 py-3`}>
        <div className="flex min-w-0 items-center gap-3">
        <Brand label={brandLabel}>
            <VersionChip backendVersion={backendVersion} />
          </Brand>
          {/* The space picker sits with the brand: it decides what every page shows (Nat 2026-11-25). */}
          {sections && <span className="hidden sm:block"><SpaceSwitcher /></span>}
        </div>

        {/* The full group needs ~990px (brand + space picker + host picker + chip): from lg up. */}
        <div className="hidden lg:flex items-center gap-2 text-xs font-mono shrink-0">
          <HostPicker />
          <BackendChip ping={ping} />
          {topRowExtras}
        </div>
        <div className="flex lg:hidden items-center gap-2 text-xs font-mono shrink-0">
          <BackendChip ping={ping} />
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="app-main-nav"
            onClick={() => setMenuOpen((o) => !o)}
            className="px-3 py-1.5 rounded-lg border border-border text-[13px] font-sans text-text-primary bg-transparent cursor-pointer"
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>

      <nav
        id="app-main-nav"
        className={`${sections ? 'flex flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap' : `${menuOpen ? 'flex' : 'hidden'} md:flex flex-wrap`} items-center gap-1 pb-3 ${PAGE_COLUMN} transition-opacity duration-150 ${
          loaded || sections ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {sections ? <SectionLinks /> : (<>
        <MainNav
          items={reorderedNav.main}
          crossOriginHref={crossOriginHref}
          combinedMode={combinedMode}
          inAppHref={inAppHref}
        />
        {!hideToolsDropdown && reorderedNav.tools.length > 0 && (
          <>
            <span className="w-px h-4 bg-border mx-2" />
            <ToolsDropdown
              items={reorderedNav.tools}
              crossOriginHref={crossOriginHref}
              combinedMode={combinedMode}
              inAppHref={inAppHref}
            />
          </>
        )}
        </>)}
      </nav>
      {menuOpen && (
        <div className={`${PAGE_COLUMN} lg:hidden flex flex-wrap items-center gap-2 pb-3 text-xs font-mono`}>
          {sections && <span className="sm:hidden"><SpaceSwitcher /></span>}
          <HostPicker />
          {topRowExtras}
        </div>
      )}
      {sections && <SectionSubnav />}
      {!sections && menuConfig?.subnav && menuConfig.subnav.length > 0 && (
        <SubNav items={menuConfig.subnav} />
      )}
    </header>
  );
}

export { defaultCrossOriginHref };
