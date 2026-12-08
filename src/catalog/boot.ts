/**
 * Wires the plugin catalog into a starting server (src/server.ts createStartedApp), before anything starts: the
 * installed-plugin dirs it lists, the switch the extension registry and the unified loader obey (so a plugin that is
 * off starts no routes, jobs or MCP tools), and the extension states it reports back. Tests and createApp() skip it:
 * the catalog then lists the built-in plugins only.
 */
import { extensions, setExtensionPluginSwitch } from '../extensions/index.ts';
import { setUnifiedPluginSwitch } from '../plugins/unified-loader.ts';
import { configureCatalog, extensionSwitch, pluginSwitch } from './catalog.ts';
import { configureInstalledPlugins } from './installed.ts';

export function wireCatalog(pluginDirs: string[]): void {
  configureInstalledPlugins(pluginDirs);
  setUnifiedPluginSwitch(pluginSwitch);
  setExtensionPluginSwitch(extensionSwitch());
  configureCatalog({ extensionStates: () => extensions().states() });
}
