import { UI, useChromeLayout, useT, type ChromeLayout } from '@ui-oracle/shared-ui';

/**
 * Settings, Menu layout (Nat 2026-12-09): where the menu sits. Sidebar is the default (Nat 2026-12-09); Header puts the same menu across the top. Sidebar keeps it on the
 * left edge (icon rail, a drawer on phones). Applies at once and is kept in this browser (localStorage `arra:chrome-layout`).
 */
export function ChromeLayoutCard() {
  const t = useT();
  const [layout, setLayout] = useChromeLayout();
  const choices: Array<[ChromeLayout, string]> = [['sidebar', t('settings.chrome.sidebar')], ['header', t('settings.chrome.header')]];
  return (
    <div className="bg-bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
      <h2 className="text-lg font-semibold text-text-primary mb-2">{t('settings.chrome.title')}</h2>
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div className="flex flex-col gap-1">
          <span id="chrome-layout-label" className="text-[15px] font-medium text-text-primary">{t('settings.chrome.label')}</span>
          <span className="text-[13px] text-text-secondary">{t('settings.chrome.hint')}</span>
        </div>
        <div role="radiogroup" aria-labelledby="chrome-layout-label" className="join">
          {choices.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={layout === value}
              onClick={() => setLayout(value)}
              className={`${layout === value ? UI.btnPrimary : UI.btn} join-item`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
