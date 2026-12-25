import { useStudioMode, useT, type StudioMode } from '@ui-oracle/shared-ui';

/** The switch position to a mode: on is Advanced, off is Oracle (the simple one). */
export const modeOf = (checked: boolean): StudioMode => (checked ? 'advanced' : 'oracle');

/**
 * One Advanced on/off switch at the top (Nat 2026-12-21: "ทำให้ง่ายๆ เป็น switch on/off"). Off = Oracle, the short menu;
 * on = Advanced, every page. A native checkbox with role="switch", so Space works and the hand cursor shows; the control keeps
 * the same width in both modes, and it sits where nothing after it changes with the mode (only the theme button).
 */
export function ModePill() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  return (
    <label title={t('mode.pillHint')} data-mode-pill
      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 font-sans text-[12px] text-text-secondary hover:text-text-primary">
      <span>{t('settings.mode.advanced')}</span>
      <input type="checkbox" role="switch" aria-checked={mode === 'advanced'} aria-label={t('settings.mode.advanced')}
        className="toggle toggle-sm toggle-primary cursor-pointer" checked={mode === 'advanced'}
        onChange={(e) => setMode(modeOf(e.target.checked))} />
    </label>
  );
}
