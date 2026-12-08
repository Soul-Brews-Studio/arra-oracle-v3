/**
 * Wires the plugin catalog into a starting server (src/server.ts createStartedApp), before anything starts: the
 * installed-plugin dirs it lists, the switch the extension registry and the unified loader obey (so a plugin that is
 * off starts no routes, jobs or MCP tools), and the extension states it reports back. Tests and createApp() skip it:
 * the catalog then lists the built-in plugins only. It also runs the one-time views migration (migrate-views.ts).
 */
import { extensions, setExtensionPluginSwitch } from '../extensions/index.ts';
import { setUnifiedPluginSwitch, setUnifiedRescanListener } from '../plugins/unified-loader.ts';
import { configureCatalog, extensionSwitch, pluginSwitch } from './catalog.ts';
import { configureInstalledPlugins, forgetInstalledScan } from './installed.ts';
import { migrateViewsSettings } from './migrate-views.ts';

export function wireCatalog(pluginDirs: string[]): void {
  // Before the catalog is first read: saved plugin_state and studio_nav ids of the four map views become `views` ids.
  const moved = migrateViewsSettings();
  if (moved.changed) console.log('[Catalog] moved the saved map views (map, planets, map3d, graph3d) to the plugin "views"; backup in settings.views_migration_backup');
  if (moved.error) console.warn(`[Catalog] views migration skipped: ${moved.error}`);
  configureInstalledPlugins(pluginDirs);
  setUnifiedPluginSwitch(pluginSwitch);
  setUnifiedRescanListener(forgetInstalledScan); // a reload of the plugin runtime drops the catalog's kept scan too (#3154)
  setExtensionPluginSwitch(extensionSwitch());
  configureCatalog({ extensionStates: () => extensions().states() });
}
