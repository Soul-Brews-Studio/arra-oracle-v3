/**
 * A plugin's own translations (plugin.json `i18n`, #3161): its catalog for `en` and for the active language is fetched from
 * GET /api/plugins/:name/i18n/:locale and merged under `<plugin>.*`, so its `t('title')` is `<plugin>.title` and it cannot
 * overwrite core's keys or another plugin's. Fetched once per language; a plugin that is turned off takes its keys with it.
 */
import { SOURCE_LOCALE, clearNamespace, flatten, getLocale, registerCatalog, subscribeI18n } from '@ui-oracle/shared-ui';
import { API_BASE } from '../api/oracle';

interface WithCatalogs { name: string; enabled: boolean; i18n?: string[] }

const loaded = new Set<string>();   // `<plugin>:<locale>`
let last: WithCatalogs[] = [];
let language = '';

async function fetchOne(plugin: string, locale: string): Promise<void> {
  const mark = `${plugin}:${locale}`;
  if (loaded.has(mark)) return;
  loaded.add(mark);
  try {
    const res = await fetch(`${API_BASE}/plugins/${encodeURIComponent(plugin)}/i18n/${encodeURIComponent(locale)}`);
    if (res.ok) registerCatalog(locale, flatten(await res.json()), plugin);
    else loaded.delete(mark);
  } catch { loaded.delete(mark); }
}

/** Bring in what the catalog says is needed now; forget plugins that went off. */
export async function loadPluginCatalogs(plugins: WithCatalogs[]): Promise<void> {
  last = plugins;
  const wanted = new Set<string>();
  const jobs: Array<Promise<void>> = [];
  for (const plugin of plugins) {
    if (!plugin.enabled || !plugin.i18n?.length) continue;
    for (const locale of new Set([SOURCE_LOCALE, getLocale()])) {
      if (!plugin.i18n.includes(locale)) continue;
      wanted.add(`${plugin.name}:${locale}`);
      jobs.push(fetchOne(plugin.name, locale));
    }
  }
  for (const mark of [...loaded]) {
    if (wanted.has(mark)) continue;
    const [name, locale] = mark.split(':');
    // a language not needed right now stays loaded (cheap); a plugin that is off or has no catalog any more is dropped
    const still = plugins.find((p) => p.name === name);
    if (!still || !still.enabled || !still.i18n?.includes(locale)) { loaded.delete(mark); clearNamespace(name); }
  }
  await Promise.all(jobs);
}

// A language switch needs the plugins' catalogs for the new language.
subscribeI18n(() => { if (getLocale() !== language) { language = getLocale(); void loadPluginCatalogs(last); } });
