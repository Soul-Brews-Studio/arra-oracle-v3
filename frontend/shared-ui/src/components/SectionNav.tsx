import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { getSections, locate, subscribeSections, type Section, type SectionTab } from '../sections';
import { loadSections } from '../sections-load';
import { sectionsForMode } from '../sections-mode';
import { useStudioMode } from './AppShell/use-studio-mode';
import { PillRow, pillClass } from './Pills';
import { PAGE_COLUMN } from '../tokens';
import { labelOf, useT } from '../i18n';

/**
 * Header design (Nat 2026-12-06, Paper "arra Studio — Plugins" / Style guide): one band, three rows: brand,
 * the seven section pills, then the current section's pages as an underline tab row on a tinted tray.
 * - "menu and submenu should close": no page title between the two levels any more.
 * - "hint / or arrow": a caret hangs under the active pill, shown only while the tray has tabs.
 * - "color like morphing", not an indent: the active pill's accent tint carries down into the tray.
 * Contrast (dark): inactive tab #A8A8A8 on the tray 7.8, active #E0E0E0 14.1, underline 8.4,
 * caret and pill border (accent at 60%) 3.6-3.8 against the page and the tray.
 */

/** Where a page's own tabs go (Hub: Status, Topology, …). PageHeader portals its `tabs` into it. */
export const SUBNAV_SLOT_ID = 'arra-subnav-slot';

export function subTabClass(active: boolean): string {
  return `shrink-0 whitespace-nowrap border-b-2 pb-2.5 text-sm leading-[18px] no-underline transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    active ? 'border-accent text-text-primary font-semibold' : 'border-transparent text-text-secondary hover:text-text-primary'
  }`;
}

/**
 * A page that draws the tray row itself (memory tiers, 2026-12-08) claims it: the section's own tabs step aside and the
 * page portals one row into the slot, so the header never shows two tab rows. Release on unmount.
 */
let claims = 0;
const claimListeners = new Set<() => void>();
const notifyClaims = () => { for (const listener of claimListeners) listener(); };

export function useSubnavClaim(): void {
  useLayoutEffect(() => {
    claims += 1;
    notifyClaims();
    return () => { claims -= 1; notifyClaims(); };
  }, []);
}

function useClaimed(): boolean {
  return useSyncExternalStore((listener) => { claimListeners.add(listener); return () => { claimListeners.delete(listener); }; }, () => claims > 0, () => false);
}

/** The whole menu, whatever the mode: the server's (GET /api/menu/nav) once it answers, and again whenever the Menu editor saves. */
export function useAllSections(): Section[] {
  useEffect(() => { void loadSections(); }, []);
  return useSyncExternalStore(subscribeSections, getSections, getSections);
}

/**
 * The menu to DRAW: the whole menu in Advanced, Oracle mode's few pages otherwise (sections-mode.ts). The header and the sidebar
 * both read it, so the mode is filtered here and nowhere else.
 */
export function useSections(): Section[] {
  const all = useAllSections();
  const [mode] = useStudioMode();
  return useMemo(() => sectionsForMode(all, mode), [all, mode]);
}

/** Where the URL sits in the menu: its section and its one active tab (the most specific match). */
function useLocated() {
  const sections = useSections();
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  return { sections, pathname, search, here: locate(pathname, params, sections) };
}

/** Top bar: the sections. Plain router links (absolute paths), so they work inside any mounted app. */
export function SectionLinks({ className = '' }: { className?: string }) {
  const { sections, here } = useLocated();
  const t = useT();
  const current = here?.section ?? null;
  return (
    <>
      {sections.map((s) => {
        const active = current?.key === s.key;
        return (
          <Link
            key={s.key}
            to={s.tabs[0].path}
            aria-current={active ? 'page' : undefined}
            className={`relative px-2.5 py-1.5 rounded-lg text-[13px] whitespace-nowrap transition-all duration-150 border ${
              active ? 'bg-accent/[0.12] text-accent font-semibold border-accent/60' : 'text-text-secondary hover:bg-bg-card hover:text-accent border-transparent'
            } ${className}`}
          >
            {labelOf('menu.section', s.label, t)}
            {active && (
              <svg
                aria-hidden="true"
                data-caret
                width="12"
                height="6"
                viewBox="0 0 12 6"
                className="pointer-events-none absolute left-1/2 -bottom-[7px] -ml-1.5 hidden text-accent/60 group-has-[[data-subnav]_a]/hdr:block"
              >
                <path d="M0 0 L6 6 L12 0" fill="currentColor" />
              </svg>
            )}
          </Link>
        );
      })}
    </>
  );
}

/** The current section's tab, when the URL is that tab's own page (not a detail page under it). */
export function useCurrentTab(): SectionTab | null {
  const { pathname, here } = useLocated();
  return here && pathname === here.tab.path.split('?')[0] ? here.tab : null;
}

/** The header's tab tray, once it is in the document (null in apps without the section header). */
export function useSubnavSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => setSlot(document.getElementById(SUBNAV_SLOT_ID)), []);
  return slot;
}

/**
 * Third header row: the section's pages, or the page's own tabs (portaled into the slot). The tray hides
 * itself while it holds no link, so one-page sections show no empty band. It also publishes the header's
 * height as --app-header-h, which full-screen scenes subtract (it was a guessed 100px default).
 */
export function SectionSubnav() {
  const ref = useRef<HTMLDivElement>(null);
  const { pathname, search, here } = useLocated();
  const t = useT();
  const section = here?.section ?? null;
  const claimed = useClaimed();
  const tabs = !claimed && section && section.tabs.length > 1 ? section.tabs : [];
  useEffect(() => {
    const header = ref.current?.closest('header');
    if (!header || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--app-header-h', `${header.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);
  // Phones: both rows scroll sideways, so bring the current pill and tab into view on every navigation.
  useEffect(() => {
    const header = ref.current?.closest('header');
    header?.querySelectorAll('[aria-current="page"]').forEach((el) => el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }));
  }, [pathname, search]);
  return (
    <div ref={ref} className={PAGE_COLUMN}>
      <div
        data-subnav
        role="tablist"
        aria-label={section ? t('menu.pages', { section: labelOf('menu.section', section.label, t) }) : t('menu.pagesOnly')}
        className="hidden has-[a]:flex gap-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-t-lg bg-accent/5 px-2.5 pt-2.5"
      >
        {tabs.map((tab, i) => {
          const active = here?.tab === tab;
          return (
            <Link key={`${i}:${tab.path}`} to={tab.path} role="tab" aria-selected={active} aria-current={active ? 'page' : undefined} className={subTabClass(active)}>
              {labelOf('menu.tab', tab.label, t)}
            </Link>
          );
        })}
        <span id={SUBNAV_SLOT_ID} className="contents" />
      </div>
    </div>
  );
}

/** Apps without the section header: the section's pages as one pill row in the page. */
export function SectionTabs({ className = '' }: { className?: string }) {
  const { here } = useLocated();
  const t = useT();
  const section = here?.section ?? null;
  if (!section || section.tabs.length < 2) return null;
  return (
    <PillRow label={t('menu.pages', { section: labelOf('menu.section', section.label, t) })} className={className}>
      {section.tabs.map((tab, i) => {
        const active = here?.tab === tab;
        return (
          <Link key={`${i}:${tab.path}`} to={tab.path} role="tab" aria-selected={active} aria-current={active ? 'page' : undefined} className={pillClass(active)}>
            {labelOf('menu.tab', tab.label, t)}
          </Link>
        );
      })}
    </PillRow>
  );
}
