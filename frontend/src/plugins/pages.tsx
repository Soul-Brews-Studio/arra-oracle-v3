import type { ReactNode } from 'react';
import { Route } from 'react-router-dom';
import { Feed } from '../pages/Feed';
import { Schedule } from '../pages/Schedule';
import { Pulse } from '../pages/Pulse';
import { Sessions } from '../pages/Sessions';
import { Canvas } from '../pages/Canvas';
import { Planets } from '../pages/Planets';
import { Hub } from '../pages/Hub';
import { AskPage } from '../pages/ask/AskPage';
import { MemoryDashboard } from '../pages/memory/MemoryDashboard';
import { MemoryConsolidation } from '../pages/memory/MemoryConsolidation';
import { OracleDigPage } from '../pages/dig/OracleDigPage';
import { FleetLogPage } from '../pages/fleet-log/FleetLogPage';
import { ForumPage } from '../pages/forum/ForumPage';
import { PluginGate } from './PluginGate';

/**
 * The React pages that belong to a plugin that can be turned off (docs/design/everything-is-a-plugin.md, steps 3
 * and 5). Each one opens behind its plugin's gate, so turning the plugin off closes its pages as well as its tabs.
 * The plugin names match src/catalog/builtin.ts. The pages of the required plugins (search, knowledge, dashboard,
 * admin) stay in App.tsx: they cannot be off. The map views live in pages/Memory.tsx, which asks the catalog per view.
 * tests/http/frontend/page-paths-not-reserved.test.ts reads the paths here as well as App.tsx's.
 */
export const PLUGIN_PAGES: Array<{ plugin: string; path: string; element: ReactNode }> = [
  { plugin: 'feed', path: 'feed', element: <Feed /> },
  { plugin: 'fleet-log', path: 'fleet-log', element: <FleetLogPage /> },
  { plugin: 'forum', path: 'forum', element: <ForumPage /> },
  { plugin: 'schedule', path: 'schedule', element: <Schedule /> },
  { plugin: 'pulse', path: 'pulse', element: <Pulse /> },
  { plugin: 'sessions', path: 'sessions', element: <Sessions /> },
  { plugin: 'sessions', path: 'sessions/:id', element: <Sessions /> },
  { plugin: 'canvas', path: 'canvas', element: <Canvas /> },
  { plugin: 'planets', path: 'planets', element: <Planets /> },
  { plugin: 'hub', path: 'hub', element: <Hub /> },
  { plugin: 'ask', path: 'ask', element: <AskPage /> },
  { plugin: 'memory-tiers', path: 'memory', element: <MemoryDashboard /> },
  { plugin: 'memory-tiers', path: 'memory/consolidation', element: <MemoryConsolidation /> },
  { plugin: 'oracle-dig', path: 'oracle-dig', element: <OracleDigPage /> },
  { plugin: 'oracle-dig', path: 'dig', element: <OracleDigPage /> },
];

/** The routes, each wrapped by `guard` (RequireAuth) around the plugin's gate. */
export function pluginRoutes(guard: (page: ReactNode) => ReactNode) {
  return PLUGIN_PAGES.map((page) => (
    <Route key={page.path} path={page.path} element={guard(<PluginGate name={page.plugin}>{page.element}</PluginGate>)} />
  ));
}
