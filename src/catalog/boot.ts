/**
 * Wires the plugin catalog into a starting server (src/server.ts createStartedApp), before anything starts: the
 * installed-plugin dirs it lists, the switch the extension registry and the unified loader obey (so a plugin that is
 * off starts no routes, jobs or MCP tools), and the extension states it reports back. Tests and createApp() skip it:
 * the catalog then lists the built-in plugins only.
 */
import { extensions, setExtensionPluginSwitch } from '../extensions/index.ts';
import { setUnifiedPluginSwitch, setUnifiedRescanListener } from '../plugins/unified-loader.ts';
import { configureCatalog, extensionSwitch, pluginSwitch } from './catalog.ts';
import { configureInstalledPlugins, forgetInstalledScan } from './installed.ts';

export function wireCatalog(pluginDirs: string[]): void {
  configureInstalledPlugins(pluginDirs);
  setUnifiedPluginSwitch(pluginSwitch);
  setUnifiedRescanListener(forgetInstalledScan); // a reload of the plugin runtime drops the catalog's kept scan too (#3154)
  setExtensionPluginSwitch(extensionSwitch());
  configureCatalog({ extensionStates: () => extensions().states() });
}
