/**
 * Which plugin page a pathname belongs to: the generic route (App.tsx `*`) looks the path up in the catalog's page
 * chains. Same matcher as the server's src/plugins/runtime-routes.ts `pathMatches` (`:param`, a trailing `*`), so a
 * page declared at `/sessions/:id` means the same here as on the API side. Paths with a query (`/map?view=time`) are
 * Memory's and Canvas's own and never match here.
 */
import type { CatalogPlugin, PageChain } from './catalog';

const trim = (path: string) => path.replace(/^\/+|\/+$/g, '');

/** The `:params` of `pattern` in `pathname`, or null when it does not match. */
export function matchPath(pattern: string, pathname: string): Record<string, string> | null {
  if (pattern === pathname) return {};
  const want = trim(pattern).split('/');
  const have = trim(pathname).split('/');
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i += 1) {
    const part = want[i];
    if (part === '*') return params;
    const value = have[i];
    if (value == null) return null;
    if (part.startsWith(':')) { params[part.slice(1)] = decodeURIComponent(value); continue; }
    if (part.endsWith('*')) return value.startsWith(part.slice(0, -1)) ? params : null;
    if (part !== value) return null;
  }
  return want.length === have.length ? params : null;
}

export type PluginPageState =
  | { state: 'loading' }
  | { state: 'missing'; pathname: string }
  | { state: 'ready'; plugin: CatalogPlugin; chain: PageChain; params: Record<string, string> };

/** A literal path beats a `:param` one, which beats a `*` one, when two plugins claim the same URL. */
const specificity = (path: string) => (path.includes('*') ? 0 : path.includes(':') ? 1 : 2);

export function resolvePluginPage(catalog: Map<string, CatalogPlugin> | null, pathname: string): PluginPageState {
  if (!catalog) return { state: 'loading' };
  let best: { plugin: CatalogPlugin; chain: PageChain; params: Record<string, string> } | undefined;
  for (const plugin of catalog.values()) {
    for (const chain of plugin.pageChains) {
      if (chain.path.includes('?') || !chain.modules.length) continue;
      const params = matchPath(chain.path, pathname);
      if (params && (!best || specificity(chain.path) > specificity(best.chain.path))) best = { plugin, chain, params };
    }
  }
  return best ? { state: 'ready', ...best } : { state: 'missing', pathname };
}
