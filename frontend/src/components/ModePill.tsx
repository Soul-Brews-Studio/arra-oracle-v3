import { useStudioMode, useT, type StudioMode } from '@ui-oracle/shared-ui';

/**
 * The small Oracle | Advanced switch at the top (Nat 2026-12-21: "กลับไปไว้ข้างบนเล็กๆ ดีกว่าครับ ให้กดเอา"). Both words always
 * show, only the highlight moves, so it keeps its width; it is placed where nothing after it changes with the mode (only the
 * theme button), so flipping it never moves it. Settings › Studio mode keeps the full explanation and the sound switch.
 */
export function ModePill() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const options: Array<[StudioMode, string]> = [['oracle', t('settings.mode.oracle')], ['advanced', t('settings.mode.advanced')]];
  return (
    <div role="radiogroup" aria-label={t('settings.mode.title')} title={t('mode.pillHint')} data-mode-pill
      className="inline-flex shrink-0 items-center rounded-full border border-border bg-bg-card p-0.5 font-sans text-[11px] leading-4">
      {options.map(([value, label]) => (
        <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => setMode(value)}
          className={`cursor-pointer rounded-full px-2 py-0.5 transition-colors ${mode === value ? 'bg-accent/20 font-semibold text-accent' : 'text-text-secondary hover:text-text-primary'}`}>
          {label}
        </button>
      ))}
    </div>
  );
}
