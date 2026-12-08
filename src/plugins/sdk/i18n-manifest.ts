/**
 * `i18n` in plugin.json (#3161): `{ "en": "locales/en.json", "th": "locales/th.json" }`, a catalog file per language, each
 * a JSON object of strings (flat `{ "title": "..." }` or nested; nested is flattened to `a.b`). Core merges them under the
 * plugin's own name, so `title` is `<plugin>.title` and one plugin can never overwrite another's or core's keys.
 *
 * The path stays inside the plugin's folder (a `..`, an absolute path or a symlink out is refused), ends in `.json` and may
 * sit in a sub-folder (unlike `ui[]`, which is flat): a plugin keeps its catalogs together.
 * `en` is required: it is the language every other falls back to.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isContainedPluginPath } from '../path-containment.ts';
import { flatten, type Catalog } from './i18n-translate.ts';

export const I18N_FILE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*\.json$/;
export const I18N_LOCALE = /^[a-z]{2,3}$/;
export const MAX_CATALOG_BYTES = 256 * 1024;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Throws with the field that is wrong. `undefined` (no block) is fine. */
export function validateI18nManifest(value: unknown): void {
  if (value === undefined) return;
  if (!isRecord(value) || Object.keys(value).length === 0) throw new Error('i18n must be an object: { "en": "locales/en.json" }');
  if (!('en' in value)) throw new Error('i18n needs "en": it is the language every other falls back to');
  for (const [locale, file] of Object.entries(value)) {
    if (!I18N_LOCALE.test(locale)) throw new Error(`i18n.${locale}: a locale is 2 or 3 lower-case letters (en, th)`);
    if (typeof file !== 'string' || !I18N_FILE.test(file) || file.split('/').some((part) => part.startsWith('.') || part.includes('..'))) {
      throw new Error(`i18n.${locale} must be a relative path to a .json file inside the plugin folder, got: ${JSON.stringify(file)}`);
    }
  }
}

/** What a plugin's `i18n` block says, as `{ locale: path }`; anything unusable is left out. */
export function i18nFilesOf(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const files = Object.fromEntries(Object.entries(value).filter(([locale, file]) => I18N_LOCALE.test(locale) && typeof file === 'string' && I18N_FILE.test(file)));
  return Object.keys(files).length ? files as Record<string, string> : undefined;
}

/** One language's catalog from the plugin folder, flat. A missing, oversize, escaping or unreadable file is `null`. */
export function readPluginCatalog(dir: string, files: Record<string, string> | undefined, locale: string): Catalog | null {
  const file = files?.[locale];
  if (!file) return null;
  const full = join(dir, file);
  try {
    if (!existsSync(full) || !isContainedPluginPath(dir, full) || statSync(full).size > MAX_CATALOG_BYTES) return null;
    const parsed: unknown = JSON.parse(readFileSync(full, 'utf8'));
    return isRecord(parsed) ? flatten(parsed) : null;
  } catch { return null; }
}
