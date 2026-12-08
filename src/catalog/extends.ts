/**
 * "Extend", the server half (docs/design/everything-is-a-plugin.md, step 4): a child plugin names `"extends": "views"`
 * and alters its base's manifest. Each child that is on runs in dependency order, base first, so a grandchild sees
 * what the child already changed. A child writes only what differs:
 * - a menu entry on a path the base already has: a new label, section or order for that tab (no second tab);
 * - a setting the base already has: a new default (the base keeps its form; a saved value still wins);
 * - a page on a path the base already has, with an `mjs`: a module that wraps the base's mount (frontend PluginScene
 *   loads the chain base first and hands each wrapper `next`).
 * Anything else the child declares (a new path, a new setting) stays the child's own.
 * This is the 12-03 design's `alter` idea applied to manifests: a value threaded through each plugin in order.
 */
import type { MenuEntry, PageChain, PluginDef } from './types.ts';

/**
 * Built-in plugins that became pages of `views` (2026-12): a child that still says `"extends": "map3d"` or
 * `"graph3d"` extends `views`, and wraps the page path it names (`/map?view=map3d`), so it keeps wrapping that one view.
 * A setting the child renames is its own: `spread` and `limit` are `map3dSpread` and `map3dLimit` in `views`.
 */
export const EXTENDS_ALIAS: Record<string, string> = { map3d: 'views', graph3d: 'views' };

export const extendsTarget = (name: string): string => EXTENDS_ALIAS[name] ?? name;

export interface AlterTarget {
  def: PluginDef;
  children: string[];
  chains: PageChain[];
  configDefaults: Record<string, unknown>;
}

/** The child's menu without the entries that only re-label a tab of its base. */
export function ownMenu(child: PluginDef, base: PluginDef | undefined): MenuEntry[] {
  if (!base) return child.menu ?? [];
  const basePaths = new Set((base.menu ?? []).map((entry) => entry.path));
  return (child.menu ?? []).filter((entry) => !basePaths.has(entry.path));
}

/** The child's pages without the ones that wrap a page of its base. */
export function ownPages(child: PluginDef, base: PluginDef | undefined): PluginDef['pages'] {
  if (!base) return child.pages ?? [];
  const basePaths = new Set((base.pages ?? []).map((page) => page.path));
  return (child.pages ?? []).filter((page) => !basePaths.has(page.path));
}

export function alterBase(base: AlterTarget, child: PluginDef, moduleUrl: (plugin: string, file: string) => string): void {
  base.children.push(child.name);
  const relabel = new Map((child.menu ?? []).map((entry) => [entry.path, entry]));
  base.def = {
    ...base.def,
    menu: (base.def.menu ?? []).map((entry) => {
      const change = relabel.get(entry.path);
      return change ? { ...entry, ...change, path: entry.path } : entry;
    }),
  };
  for (const [key, field] of Object.entries(child.config ?? {})) {
    if (base.def.config?.[key] && field.default !== undefined) base.configDefaults[key] = field.default;
  }
  for (const page of child.pages ?? []) {
    if (!page.mjs) continue;
    const chain = base.chains.find((c) => c.path === page.path);
    if (chain) chain.modules.push({ plugin: child.name, url: moduleUrl(child.name, page.mjs) });
  }
}
