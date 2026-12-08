/**
 * Memory views an installed plugin adds (docs/design/everything-is-a-plugin.md). The built-in views (map, planets,
 * map3d, graph3d) are listed in pages/Memory.tsx; any other `?view=<id>` is the plugin whose page chain sits on
 * `/map?view=<id>`. brain-view (~/.arra/plugins/brain-view) declares `/map?view=brain`, so installing it is the whole
 * change: no Studio build names it.
 */
import type { CatalogPlugin, PageChain } from './catalog';

export interface PluginView {
  plugin: CatalogPlugin;
  modules: Array<{ plugin: string; url: string }>;
  /** The page chain itself: its kind (scene, dom, react) says whether Memory needs a WebGL scene at all. */
  chain: PageChain;
}

export function pluginView(catalog: Map<string, CatalogPlugin> | null | undefined, id: string | null): PluginView | undefined {
  if (!catalog || !id) return undefined;
  const path = `/map?view=${id}`;
  for (const plugin of catalog.values()) {
    const chain = plugin.pageChains.find((c) => c.path === path);
    if (chain?.modules.length) return { plugin, modules: chain.modules, chain };
  }
  return undefined;
}
