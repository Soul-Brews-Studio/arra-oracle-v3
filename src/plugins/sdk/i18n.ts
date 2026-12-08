/**
 * `host.i18n` (#3161, SDK 0.2.6; needs `i18n`): the plugin's own translations, for text the plugin makes on the server (an
 * MCP tool's answer, an API error, a report). The catalogs are the files its plugin.json `i18n` names; keys are written as in
 * those files (no `<plugin>.` prefix). The rules are the Studio's `t` (i18n-translate.ts): the active language, then `en`,
 * then the key itself, `{name}` variables, `count` plurals, `{n:number}` and `{when:date}` through `Intl`.
 *
 * The active language is the user's choice (Settings, `ui_locale`, per tenant); a call may pass a `locale` of its own
 * (a request's `Accept-Language`, an argument of the tool). Catalogs are read from disk once per `host` object, which lives
 * for one handler call, so an edited file shows on the next call.
 */
import { getScopedSetting } from '@/db/scoped-settings.ts';
import { readPluginCatalog } from './i18n-manifest.ts';
import { SOURCE_LOCALE, baseLocale, translate, type Catalog, type Vars } from './i18n-translate.ts';
import type { HostI18n } from './types.ts';

export const LOCALE_SETTING = 'ui_locale';

/** The language the user chose in Settings, or `en`. A broken database is `en`. */
export function activeLocale(): string {
  try { return baseLocale(getScopedSetting(LOCALE_SETTING)) || SOURCE_LOCALE; } catch { return SOURCE_LOCALE; }
}

export function createHostI18n(plugin: { dir: string; i18n?: Record<string, string> }): HostI18n {
  const read = new Map<string, Catalog>();
  const catalogs = new Proxy({} as Record<string, Catalog>, {
    get(_target, locale: string) {
      if (!read.has(locale)) read.set(locale, readPluginCatalog(plugin.dir, plugin.i18n, locale) ?? {});
      return read.get(locale);
    },
  });
  return {
    t: (key: string, vars?: Vars, locale?: string) => translate(catalogs, baseLocale(locale) || activeLocale(), key, vars),
    locale: activeLocale,
    locales: () => Object.keys(plugin.i18n ?? {}).sort(),
  };
}
