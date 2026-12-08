/**
 * Studio's language (#3161): which catalogs ship, which one is active, and where the choice is kept.
 *
 * Order: the user's saved choice (server setting `ui_locale`, cached in localStorage so the first paint is already right),
 * else the browser's languages, else `en`. Switching applies at once (`setLocale` re-renders every `useT()`), is cached
 * here and saved with POST /api/settings. `en` is the source language and every other falls back to it, then to the key.
 * A new language is one more JSON file in ../locales/ and one line below.
 */
import { SOURCE_LOCALE, baseLocale, getLocale, pickLocale, registerCatalog, setLocale } from '@ui-oracle/shared-ui';
import { API_BASE } from '../api/oracle';
import en from '../locales/en.json';
import th from '../locales/th.json';

export const CATALOGS: Record<string, Record<string, string>> = { en, th };
export const LOCALE_KEY = 'arra:locale';
const supported = Object.keys(CATALOGS);

/** The language the user picked, or null for "follow the browser". */
export function savedLocale(): string | null {
  try { return baseLocale(localStorage.getItem(LOCALE_KEY)) || null; } catch { return null; }
}

const remember = (locale: string | null) => {
  try { if (locale) localStorage.setItem(LOCALE_KEY, locale); else localStorage.removeItem(LOCALE_KEY); } catch { /* no storage: the choice lasts until reload */ }
};

const fromBrowser = () => pickLocale(typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language], supported);

/** Register the shipped catalogs and pick the starting language. Call once, before the first render. */
export function initI18n(): void {
  for (const [locale, catalog] of Object.entries(CATALOGS)) registerCatalog(locale, catalog);
  setLocale(savedLocale() ?? fromBrowser());
}

/** The server's saved choice wins over this browser's cache (another browser may have changed it). Silent when it cannot ask. */
export async function syncLocaleFromServer(): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/settings`);
    if (!res.ok) return;
    const body = await res.json();
    if (typeof body?.locale !== 'string' && body?.locale !== null) return;   // not the settings answer (a login page, an error)
    const saved = baseLocale(body.locale);
    remember(saved && supported.includes(saved) ? saved : null);
    setLocale(saved && supported.includes(saved) ? saved : fromBrowser());
  } catch { /* offline: the cached choice stays */ }
}

/** Switch now; `null` goes back to the browser's language. Returns an error sentence when the server would not keep it. */
export async function chooseLocale(choice: string | null): Promise<string | null> {
  const next = choice && supported.includes(choice) ? choice : null;
  remember(next);
  setLocale(next ?? fromBrowser());
  try {
    const res = await fetch(`${API_BASE}/settings`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ locale: next }) });
    const body = await res.json().catch(() => ({}));
    return res.ok ? null : String(body?.error ?? `HTTP ${res.status}`);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export const activeLocale = () => getLocale() || SOURCE_LOCALE;
export const supportedLocales = () => [...supported];
