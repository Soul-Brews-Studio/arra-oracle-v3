import { useId } from 'react';
import { useT } from '../../i18n';
import { useStudioMode } from '../AppShell/use-studio-mode';

/**
 * The Oracle / Advanced switch: on = Advanced (the whole Studio), off = Oracle mode. Beside the machine chip in the sidebar
 * footer and in the top bar's extras (both draw StudioExtras). The choice is kept in this browser (use-studio-mode.ts).
 */
export function StudioModeToggle() {
  const t = useT();
  const id = useId();
  const [mode, setMode] = useStudioMode();
  return (
    <label htmlFor={id} className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-text-secondary" data-studio-mode-toggle>
      <span>{t('mode.advanced')}</span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        className="toggle toggle-xs"
        checked={mode === 'advanced'}
        onChange={(e) => setMode(e.target.checked ? 'advanced' : 'oracle')}
      />
    </label>
  );
}
