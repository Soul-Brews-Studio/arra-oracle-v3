import { useT } from '../../i18n';
import { toggleTheme, useTheme } from '../../theme';

const svg = (d: React.ReactNode) => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
);
const MOON = svg(<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />);
const SUN = svg(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>);

/**
 * The humble light / dark switch: one 32px ghost icon button. It shows the mode a click switches TO (moon in light,
 * sun in dark), so the icon always names the action.
 */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const t = useT();
  const [theme] = useTheme();
  const label = theme === 'dark' ? t('theme.toLight') : t('theme.toDark');
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      data-theme-toggle={theme}
      className={`inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-card hover:text-accent ${className}`}
    >
      {theme === 'dark' ? SUN : MOON}
    </button>
  );
}
