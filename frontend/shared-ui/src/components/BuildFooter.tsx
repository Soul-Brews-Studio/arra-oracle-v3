import { useEffect, useRef } from 'react';
import { useT } from '../i18n';
/**
 * End-of-page footer showing the frontend build version and build date.
 * In document flow (not fixed): a fixed stamp sat on top of legends, graphs and
 * menu rows. It publishes its height as --app-footer-h, which full-screen scenes subtract (SCENE_HEIGHT), so a
 * scene page fits the viewport exactly instead of scrolling the scene's top under the sticky header.
 * Version comes from __APP_VERSION__ (v<pkg>+<gitHash>) and the date from
 * __BUILD_DATE__ (ISO string), both injected by each app's vite.config.ts.
 */
function formatBuildDate(iso: string): string {
  if (!iso || iso === 'dev') return 'dev';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Always rendered in GMT (getUTC*), never the viewer's local time, so the
  // stamp means the same thing on every machine. e.g. "2026-07-15 14:32 GMT"
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} GMT`
  );
}

export function BuildFooter() {
  const t = useT();
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const set = () => document.documentElement.style.setProperty('--app-footer-h', `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';
  const built =
    typeof __BUILD_DATE__ !== 'undefined' ? formatBuildDate(__BUILD_DATE__) : 'dev';
  return (
    <footer
      ref={ref}
      className="flex justify-center py-3"
      aria-label={t('footer.label')}
    >
      <span className="text-[10px] font-mono text-text-muted/70">
        {t('footer.build', { version, built })}
      </span>
    </footer>
  );
}
