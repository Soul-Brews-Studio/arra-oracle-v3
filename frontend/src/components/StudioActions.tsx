import { ThemeToggle, useT } from '@ui-oracle/shared-ui';

/** Opens the command palette the same way ⌘K / Ctrl+K does (App's CommandPaletteHotkey listens on window). */
const openPalette = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, ctrlKey: true, bubbles: true }));

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const ghost = 'inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-card hover:text-accent';

/**
 * The page-wide actions of the sidebar layout's top bar (Paper S1/D1): search that opens ⌘K, reload, then light/dark.
 * The same three on every page; on phones they sit in the phone bar.
 */
export function StudioActions() {
  const t = useT();
  return (
    <>
      <button type="button" onClick={openPalette} data-topbar-search
        className="hidden h-8 w-64 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-left text-xs text-text-muted hover:border-border-hover lg:inline-flex">
        {svg(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>)}
        <span className="flex-1">{t('topbar.search')}</span>
        <kbd className="rounded border border-border px-1.5 font-sans text-[11px]">⌘K</kbd>
      </button>
      <button type="button" onClick={() => window.location.reload()} aria-label={t('topbar.reload')} title={t('topbar.reload')} className={ghost} data-topbar-reload>
        {svg(<><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></>)}
      </button>
      <ThemeToggle />
    </>
  );
}
