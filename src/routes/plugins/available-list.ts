/**
 * GET /api/plugins/available[?provides=embedder&q=text]: plugins that exist in the static plugin index
 * (ORACLE_PLUGIN_INDEX, src/catalog/available.ts) but are not installed, each with `installed: false` and the `source`
 * to pass to POST /api/plugins/install. An index that cannot be fetched is an empty list (or the last copy) plus
 * `warnings`, never an error. Nothing in the index is trusted as a manifest: install still validates the repo's own.
 */
import { t } from 'elysia';
import { availablePlugins } from '@/catalog/available.ts';
import { route } from '../route.ts';

export default route('GET /api/plugins/available', (app, path) => app.get(path, ({ query }) => availablePlugins({ provides: query.provides, q: query.q }), {
  query: t.Object({ provides: t.Optional(t.String()), q: t.Optional(t.String()) }),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Plugins in the static index that are not installed yet' },
}));
