/**
 * The client's `t()` (#3161): one catalog store for the page, the active locale, and a hook that re-renders when
 * either changes, so a language switch needs no reload. The rules are translate.ts's. Studio registers `en` and
 * `th` from frontend/src/locales/ at start (frontend/src/i18n/boot.ts); a plugin's own catalog is registered under
 * its name (`registerCatalog('th', {...}, 'hub')` makes `hub.<key>`).
 *
 * `t()` outside a component reads the locale as it is now but does not re-render anything: inside a component use
 * `useT()`, which does. `useT('hub')` is `t` for a plugin: it tries `hub.<key>` first, then the plain key, so a
 * plugin can reuse core's strings (`common.loading`) and override nothing by accident.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { SOURCE_LOCALE, baseLocale, formatDate, formatNumber, translate, type Catalog, type Vars } from './translate';

export { SOURCE_LOCALE, baseLocale, flatten, formatDate, formatNumber, interpolate, pickLocale, translate } from './translate';
export type { Catalog, Vars } from './translate';

export type TFunction = (key: string, vars?: Vars) => string;

const catalogs: Record<string, Catalog> = {};
const listeners = new Set<() => void>();
let locale = SOURCE_LOCALE;
let version = 0;   // bumps on every change, so useSyncExternalStore sees one number

const changed = () => { version += 1; for (const listener of [...listeners]) listener(); };

/** Add (or replace) keys of one locale. `namespace` prefixes every key: a plugin's `title` becomes `<plugin>.title`. */
export function registerCatalog(forLocale: string, entries: Catalog, namespace?: string): void {
  const code = baseLocale(forLocale);
  if (!code) return;
  const target = (catalogs[code] ??= {});
  for (const [key, text] of Object.entries(entries)) target[namespace ? `${namespace}.${key}` : key] = text;
  changed();
}

/** Drop every key under `<namespace>.` (a plugin that was turned off or reloaded). */
export function clearNamespace(namespace: string): void {
  for (const catalog of Object.values(catalogs)) for (const key of Object.keys(catalog)) if (key.startsWith(`${namespace}.`)) delete catalog[key];
  changed();
}

export const hasKey = (forLocale: string, key: string) => key in (catalogs[baseLocale(forLocale)] ?? {});
export const getLocale = () => locale;
export const getLocales = () => Object.keys(catalogs).sort();

export function setLocale(next: string): void {
  const code = baseLocale(next) || SOURCE_LOCALE;
  if (code === locale) return;
  locale = code;
  if (typeof document !== 'undefined') document.documentElement.lang = code;
  changed();
}

export function subscribeI18n(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** The active locale, as the page's `t` reads it. */
export function t(key: string, vars?: Vars): string {
  return translate(catalogs, locale, key, vars);
}

/** `t` for a plugin: `<plugin>.<key>` first, then `<key>`. */
export function scoped(namespace: string): TFunction {
  return (key, vars) => translate(catalogs, locale, [`${namespace}.${key}`, key], vars);
}

export const formatN = (value: number, options?: Intl.NumberFormatOptions) => formatNumber(value, locale, options);
export const formatD = (value: Date | number | string, options?: Intl.DateTimeFormatOptions) => formatDate(value, locale, options);

const snapshot = () => version;

/** `t` that re-renders its component when the language or a catalog changes. */
export function useT(namespace?: string): TFunction {
  const seen = useSyncExternalStore(subscribeI18n, snapshot, snapshot);
  // `seen` is the cache key: a new catalog or locale makes a new function, so memoised children re-render too
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo<TFunction>(() => (namespace ? scoped(namespace) : (key, vars) => t(key, vars)), [namespace, seen]);
}

/** The active locale, re-rendering on a change. */
export function useLocale(): string {
  useSyncExternalStore(subscribeI18n, snapshot, snapshot);
  return locale;
}

/**
 * A label the menu or a plugin sent (its text is data, not code): `<prefix>.<slug of the label>` when the catalog has
 * one, else the label as it came. So "Overview" is translated and a tab a user renamed stays as they wrote it.
 */
export function labelOf(prefix: string, label: string, translateFn: TFunction = t): string {
  const key = `${prefix}.${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  const text = translateFn(key);
  return text === key ? label : text;
}
