/**
 * Brings the server's Studio menu (GET /api/menu/nav) into the header. The last menu this backend served is kept in
 * localStorage, so the first paint is already the saved menu instead of the default flashing first. Host-scoped like
 * the old menu cache (components/AppHeader/use-menu.ts): another backend has another menu.
 */
import { apiUrl } from './host';
import { asSections, setSections } from './sections';

const cacheKey = () => `studio:nav:v1::${apiUrl('/api')}`;
let inflight: Promise<void> | null = null;

/** The menu this backend served last time, if this browser has one. Runs once, when this module loads. */
function restoreCachedSections(): void {
  try {
    const cached = asSections(JSON.parse(localStorage.getItem(cacheKey()) ?? 'null'));
    if (cached) setSections(cached);
  } catch {
    // No storage here (tests, private mode), or nothing usable in it: the default stays.
  }
}
restoreCachedSections();

/** Ask the server for the menu, once per page load unless `force`; keep the current menu when it cannot answer. */
export function loadSections(force = false): Promise<void> {
  if (inflight && !force) return inflight;
  inflight = (async () => {
    try {
      const res = await fetch(apiUrl('/api/menu/nav'));
      if (!res.ok) return;
      const sections = asSections((await res.json())?.sections);
      if (!sections) return;
      setSections(sections);
      try { localStorage.setItem(cacheKey(), JSON.stringify(sections)); } catch { /* storage full or off */ }
    } catch {
      // Server unreachable: the cached or default menu stays.
    }
  })();
  return inflight;
}
