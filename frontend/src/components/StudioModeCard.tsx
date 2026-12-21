import { UI, useStudioMode, useT, type StudioMode } from '@ui-oracle/shared-ui';

/**
 * Settings, Studio mode (Nat 2026-12-21: "อันนี้เอาไว้หน้า Setting ก็ได้ครับ"): the Oracle / Advanced switch lives here, not in the
 * header or the sidebar footer. Oracle mode shows the short menu (Search, Feed, Memory, Connect, Settings), so this card is always
 * reachable. Applies at once and is kept in this browser (use-studio-mode.ts).
 */
export function StudioModeCard() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const choices: Array<[StudioMode, string]> = [['oracle', t('settings.mode.oracle')], ['advanced', t('settings.mode.advanced')]];
  return (
    <div className={`${UI.card} mb-6`} data-studio-mode-card>
      <h2 className="text-lg font-semibold text-text-primary mb-2">{t('settings.mode.title')}</h2>
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div className="flex flex-col gap-1">
          <span id="studio-mode-label" className="text-[15px] font-medium text-text-primary">{t('settings.mode.label')}</span>
          <span className="text-[13px] text-text-secondary">{t('settings.mode.hint')}</span>
        </div>
        <div role="radiogroup" aria-labelledby="studio-mode-label" className="join">
          {choices.map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
              className={`${mode === value ? UI.btnPrimary : UI.btn} join-item`}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
