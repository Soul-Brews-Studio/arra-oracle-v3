/**
 * GET /api/plugins/catalog: every plugin, built-in and installed (docs/design/everything-is-a-plugin.md): tier, on or
 * off and why, the header tabs it adds, its pages, its settings with their values, what it extends. `?name=` for one,
 * `?tier=` or `?provides=` (embedder, page, mcp, api, cli, server, menu, ...; an unknown value is an empty list) to
 * filter. The MCP tool oracle_plugins answers the same.
 */
import { t } from 'elysia';
import { catalogOutline, readCatalog } from '@/catalog/catalog.ts';
import { filterByProvides } from '@/plugins/provides.ts';
import { route } from '../route.ts';

const tier = t.Union([t.Literal('core'), t.Literal('standard'), t.Literal('extra')]);

export default route('GET /api/plugins/catalog', (app, path) => app.get(path, ({ query, set }) => {
  const all = readCatalog();
  if (query.name) {
    const plugin = all.find((p) => p.name === query.name);
    if (!plugin) {
      set.status = 404;
      return { error: `no plugin named ${JSON.stringify(query.name)}`, names: all.map((p) => p.name) };
    }
    return { plugin, outline: catalogOutline([plugin]) };
  }
  const plugins = filterByProvides(query.tier ? all.filter((p) => p.tier === query.tier) : all, query.provides);
  const count = (t: string) => all.filter((p) => p.tier === t).length;
  return {
    plugins,
    counts: { core: count('core'), standard: count('standard'), extra: count('extra'), on: all.filter((p) => p.enabled).length, off: all.filter((p) => !p.enabled).length },
    outline: catalogOutline(plugins),
  };
}, {
  query: t.Object({ name: t.Optional(t.String()), tier: t.Optional(tier), provides: t.Optional(t.String()) }),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Every plugin: tier, on or off and why, tabs, pages, settings' },
}));
