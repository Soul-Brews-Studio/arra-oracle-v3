/**
 * GET /api/plugins/:name/i18n/:locale: one translation catalog a plugin ships (plugin.json `i18n`, #3161), as a flat
 * JSON object of strings, for the Studio to merge under `<plugin>.*`. Only a file the manifest names, inside the plugin's
 * own folder (a symlink out is refused), at most 256 KiB, from a plugin that is on. The file's keys are not prefixed
 * here: the Studio does that, so a plugin can never write into core's or another plugin's keys.
 */
import { readCatalog } from '@/catalog/catalog.ts';
import { installedPlugins } from '@/catalog/installed.ts';
import { I18N_LOCALE, readPluginCatalog } from '@/plugins/sdk/i18n-manifest.ts';
import { t } from 'elysia';
import { route } from '../route.ts';

export default route('GET /api/plugins/:name/i18n/:locale', (app, path) => app.get(path, ({ params, set }) => {
  const notFound = (why: string) => { set.status = 404; return { error: why, name: params.name, locale: params.locale }; };
  if (!I18N_LOCALE.test(params.locale)) { set.status = 400; return { error: 'a locale is 2 or 3 lower-case letters (en, th)' }; }
  const plugin = readCatalog().find((p) => p.name === params.name);
  if (!plugin?.i18n?.includes(params.locale)) return notFound('the plugin ships no catalog for that language');
  if (!plugin.enabled) return notFound(`plugin ${params.name} is off`);
  const installed = installedPlugins().find((p) => p.def.name === params.name);
  const catalog = installed ? readPluginCatalog(installed.dir, installed.def.i18n, params.locale) : null;
  if (!catalog) return notFound('the catalog file is missing, too large or not a JSON object');
  set.headers['cache-control'] = 'no-cache';
  return catalog;
}, {
  params: t.Object({ name: t.String({ minLength: 1 }), locale: t.String({ minLength: 1 }) }),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: "A translation catalog from an installed plugin's folder (plugin.json i18n)" },
}));
