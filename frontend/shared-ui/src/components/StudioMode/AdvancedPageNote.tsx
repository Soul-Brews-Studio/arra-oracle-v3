import { useLocation } from 'react-router-dom';
import { useT } from '../../i18n';
import { locate } from '../../sections';
import { PAGE_COLUMN } from '../../tokens';
import { useSections } from '../SectionNav';
import { useStudioMode } from '../AppShell/use-studio-mode';

/**
 * Oracle mode hides pages, it never closes them: a link or bookmark to a hidden page still opens it, with this note on top
 * (Nat 2026-12-21). A page is "hidden" when it is not on the menu Oracle mode draws (useSections), so the rule has one source.
 */
export function AdvancedPageNote() {
  const t = useT();
  const [mode, setMode] = useStudioMode();
  const { pathname, search } = useLocation();
  const sections = useSections();
  if (mode !== 'oracle' || locate(pathname, new URLSearchParams(search), sections)) return null;
  return (
    <div className={`${PAGE_COLUMN} pt-3`} data-advanced-note>
      <p className="m-0 flex flex-wrap items-center gap-x-2 rounded-lg border border-border bg-bg-card px-3 py-2 text-sm text-text-secondary">
        <span>{t('mode.advancedPage')}</span>
        <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setMode('advanced')}>{t('mode.switchAdvanced')}</button>
      </p>
    </div>
  );
}
