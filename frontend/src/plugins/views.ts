/**
 * Memory views (docs/design/everything-is-a-plugin.md). Every `/map?view=<id>` is the plugin whose page chain sits on
 * that path: `views` (Map, Planets, Map 3D, Graph 3D), time-travel (`time`), brain-view (`brain`). No Studio build
 * names a view, so installing or removing a plugin is the whole change.
 */
import { pluginOptions, type CatalogPlugin, type PageChain } from './catalog';

export interface PluginView {
  plugin: CatalogPlugin;
  modules: Array<{ plugin: string; url: string }>;
  /** The page chain itself: its kind (scene, dom, react) says whether Memory needs a WebGL scene at all. */
  chain: PageChain;
}

type Catalog = Map<string, CatalogPlugin> | null | undefined;
const VIEW_PATH = /^\/map\?view=([^&]+)$/;
const NO_ORDER = 1000;

/** The Map view's header tab is plain `/map` (its page chain is `/map?view=map`): every other tab path is its chain path. */
const tabPath = (id: string) => (id === 'map' ? '/map' : `/map?view=${id}`);

export function pluginView(catalog: Catalog, id: string | null): PluginView | undefined {
  if (!catalog || !id) return undefined;
  const path = `/map?view=${id}`;
  for (const plugin of catalog.values()) {
    const chain = plugin.pageChains.find((c) => c.path === path);
    if (chain?.modules.length) return { plugin, modules: chain.modules, chain };
  }
  return undefined;
}

/** A view is off when its plugin is off, or when the plugin's settings say `<id>Enabled: false` (one plugin, several views). */
export function viewOff(plugin: CatalogPlugin, id: string): boolean {
  return !plugin.enabled || pluginOptions(plugin)[`${id}Enabled`] === false;
}

/** The title row: the menu entry of this view (`views` has four, all in Memory), else the first entry, else the plugin. */
export function viewTitle(plugin: CatalogPlugin, id: string): string {
  const entry = plugin.menu?.find((m) => m.path === tabPath(id));
  return entry?.label ?? plugin.menu?.[0]?.label ?? plugin.name;
}

/**
 * The view `/map` opens when it names none: the first one that is on, in the order of the Memory header (`tabs` are its
 * tab paths, as the user arranged them; a view with no tab there, hidden or not yet placed, comes after those), then
 * by the plugin's own menu order, then catalog order. Undefined when no installed plugin brings a view.
 */
export function firstView(catalog: Catalog, tabs: string[] = []): string | undefined {
  if (!catalog) return undefined;
  const ranked: Array<{ id: string; at: number; order: number; index: number }> = [];
  let index = 0;
  for (const plugin of catalog.values()) {
    index += 1;
    for (const chain of plugin.pageChains) {
      const id = VIEW_PATH.exec(chain.path)?.[1];
      if (!id || !chain.modules.length || viewOff(plugin, id)) continue;
      const at = tabs.indexOf(tabPath(id));
      const order = plugin.menu?.find((m) => m.path === tabPath(id))?.order ?? NO_ORDER;
      ranked.push({ id, at: at < 0 ? Infinity : at, order, index });
    }
  }
  ranked.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1) || a.order - b.order || a.index - b.index);
  return ranked[0]?.id;
}
