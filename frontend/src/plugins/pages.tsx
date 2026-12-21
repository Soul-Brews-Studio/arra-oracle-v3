import type { ReactNode } from 'react';
import { Route } from 'react-router-dom';
import { Pulse } from '../pages/Pulse';
import { Feed } from '../pages/feed/Feed';
import { Traces } from '../pages/traces/Traces';
import { MemoryTiers } from '../pages/memory-tiers/MemoryTiers';
import { Vaults } from '../pages/vaults/Vaults';
import { OracleDigPage } from '../pages/dig/OracleDigPage';
import { ContentTypes } from '../pages/content-types/ContentTypes';
import { ContentTypeEditor } from '../pages/content-types/ContentTypeEditor';
import { PluginGate } from './PluginGate';

/**
 * The React pages that belong to a plugin that can be turned off (docs/design/everything-is-a-plugin.md, steps 3
 * and 5). Each one opens behind its plugin's gate, so turning the plugin off closes its pages as well as its tabs.
 * The plugin names match src/catalog/builtin.ts. The pages of the required plugins (search, knowledge's note page, dashboard,
 * admin) stay in App.tsx: they cannot be off. The map views are the installed plugin `views`: pages/Memory.tsx hosts them at /map?view=, the generic plugin page at /planets.
 * tests/http/frontend/page-paths-not-reserved.test.ts reads the paths here as well as App.tsx's.
 */
export const PLUGIN_PAGES: Array<{ plugin: string; path: string; element: ReactNode }> = [
  { plugin: 'pulse', path: 'pulse', element: <Pulse /> },
  { plugin: 'oracle-dig', path: 'oracle-dig', element: <OracleDigPage /> },
  { plugin: 'oracle-dig', path: 'dig', element: <OracleDigPage /> },
  { plugin: 'tiers', path: 'memory', element: <MemoryTiers /> },
  { plugin: 'traces', path: 'traces', element: <Traces /> },
  { plugin: 'traces', path: 'traces/:id', element: <Traces /> },
  { plugin: 'knowledge-feed', path: 'feed', element: <Feed /> },
  { plugin: 'vault-scanner', path: 'vaults', element: <Vaults /> },
  { plugin: 'admin', path: 'settings/content-types', element: <ContentTypes /> },
  { plugin: 'admin', path: 'settings/content-types/:key', element: <ContentTypeEditor /> },
];

/** The routes, each wrapped by `guard` (RequireAuth) around the plugin's gate. */
export function pluginRoutes(guard: (page: ReactNode) => ReactNode) {
  return PLUGIN_PAGES.map((page) => (
    <Route key={page.path} path={page.path} element={guard(<PluginGate name={page.plugin}>{page.element}</PluginGate>)} />
  ));
}
