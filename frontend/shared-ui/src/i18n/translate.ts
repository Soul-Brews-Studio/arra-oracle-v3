/**
 * The pure half of `t()` (#3161): no React, no DOM, no state, so Studio, a plugin's bundle and the server all run
 * the same rules. src/plugins/sdk/i18n-translate.ts is the server's copy (src/ cannot import from frontend/: the
 * Docker build and the npm package carry only src/); tests/plugins/sdk/i18n-parity.test.ts runs one table of cases
 * through both and fails when they differ.
 *
 * - Catalogs are flat: `{ "header.menu": "Menu" }`. A key is `area.thing` in lower case.
 * - Fallback chain: the active locale, then `en`, then the key itself. A key nobody has shows as itself, never blank.
 * - `{name}` is replaced by `vars.name`; `{n:number}`, `{when:date}`, `{when:time}`, `{when:datetime}` format through `Intl`.
 *   A `{name}` with no value stays as written, so a missing variable is visible instead of an empty gap.
 * - Plurals: when `vars.count` is a number the key `<key>_<category>` is tried first, the category from
 *   `Intl.PluralRules` of the locale being read (`one`, `other`, ... Thai has only `other`), then `<key>_other`, then `<key>`.
 */
export type Catalog = Record<string, string>;
export type Vars = Record<string, string | number | Date | null | undefined>;
export const SOURCE_LOCALE = 'en';

const PLACEHOLDER = /\{(\w+)(?::(number|date|time|datetime))?\}/g;
const rules = new Map<string, Intl.PluralRules>();

/** `th-TH`, `th_TH` and `TH` all mean `th`; anything that is not a language tag gives ''. */
export function baseLocale(tag: string | null | undefined): string {
  const base = String(tag ?? '').trim().toLowerCase().replace('_', '-').split('-')[0];
  return /^[a-z]{2,3}$/.test(base) ? base : '';
}

/** The first candidate (a saved setting, then the browser's languages) whose language is supported; `en` when none is. */
export function pickLocale(candidates: Array<string | null | undefined>, supported: readonly string[]): string {
  for (const candidate of candidates) {
    const base = baseLocale(candidate);
    if (base && supported.includes(base)) return base;
  }
  return SOURCE_LOCALE;
}

const safe = (locale: string) => { try { return Intl.getCanonicalLocales(locale)[0] ?? SOURCE_LOCALE; } catch { return SOURCE_LOCALE; } };

export function formatNumber(value: number, locale: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(safe(locale), options).format(value);
}

const DATE_STYLES: Record<string, Intl.DateTimeFormatOptions> = {
  date: { dateStyle: 'medium' },
  time: { timeStyle: 'short' },
  datetime: { dateStyle: 'medium', timeStyle: 'short' },
};

/** A Date, or a timestamp in ms or an ISO string; an unreadable value is shown as it was given. */
export function formatDate(value: Date | number | string, locale: string, options: Intl.DateTimeFormatOptions = DATE_STYLES.date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat(safe(locale), options).format(date);
}

export function interpolate(template: string, vars: Vars | undefined, locale: string): string {
  if (!vars || !template.includes('{')) return template;
  return template.replace(PLACEHOLDER, (whole, name: string, kind?: string) => {
    const value = vars[name];
    if (value === undefined || value === null) return whole;
    if (kind === 'number') return typeof value === 'number' ? formatNumber(value, locale) : whole;
    if (kind) return value instanceof Date || typeof value === 'number' || typeof value === 'string' ? formatDate(value, locale, DATE_STYLES[kind]) : whole;
    return String(value);
  });
}

function pluralCategory(locale: string, count: number): string {
  let rule = rules.get(locale);
  if (!rule) { rule = new Intl.PluralRules(safe(locale)); rules.set(locale, rule); }
  return rule.select(count);
}

/** The template for `key` in one locale's catalog, with the plural variant when `count` asks for one. */
function find(catalog: Catalog | undefined, key: string, locale: string, count: number | undefined): string | undefined {
  if (!catalog) return undefined;
  if (count !== undefined) {
    const plural = catalog[`${key}_${pluralCategory(locale, count)}`] ?? catalog[`${key}_other`];
    if (plural !== undefined) return plural;
  }
  return catalog[key];
}

/**
 * `keys` are tried in order inside each locale of the chain (a plugin's `<plugin>.<key>` before the plain `<key>`).
 * `chain` is `[active, 'en']`; the key itself comes last.
 */
export function translate(catalogs: Record<string, Catalog>, locale: string, keys: string | string[], vars?: Vars): string {
  const list = Array.isArray(keys) ? keys : [keys];
  const count = typeof vars?.count === 'number' ? vars.count : undefined;
  for (const at of locale === SOURCE_LOCALE ? [SOURCE_LOCALE] : [locale, SOURCE_LOCALE]) {
    for (const key of list) {
      const template = find(catalogs[at], key, at, count);
      if (template !== undefined) return interpolate(template, vars, at);
    }
  }
  return list[list.length - 1];
}

/** `{ a: { b: "x" } }` as `{ "a.b": "x" }`: a plugin may write its catalog nested; only strings are kept. */
export function flatten(value: unknown, prefix = '', out: Catalog = {}): Catalog {
  if (typeof value === 'string') { if (prefix) out[prefix] = value; return out; }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) flatten(child, prefix ? `${prefix}.${key}` : key, out);
  }
  return out;
}
