// Route modules of the built-in extensions, by extension name. Only src/server.ts imports this file: the
// extension definitions (src/extensions/index.ts) are also imported by search, workers and the CLI for their hooks,
// and carrying route code there made an import cycle. In the bundled server (dist/, the Docker image) that cycle
// ran tsyringe before reflect-metadata and the server died at start (2026-12-04); the lazy require() tried
// first also broke `bun build` (a required module may not have top-level await).
import askRoutes from './ask/routes.ts';
import canvasRoutes from './canvas/routes.ts';
import conceptsRoutes from './concepts/routes.ts';
import dashboardRoutes from './dashboard/routes.ts';
import exportRoutes from './export/routes.ts';
import federationRoutes from './federation/routes.ts';
import feedRoutes from './feed/routes.ts';
import fleetLogRoutes from './fleet-log/routes.ts';
import forumRoutes from './forum/routes.ts';
import indexerRoutes from './indexer/routes.ts';
import knowledgeRoutes from './knowledge/routes.ts';
import memoryRoutes from './memory/routes.ts';
import oldStudioCompatRoutes from './old-studio-compat/routes.ts';
import researchRoutes from './research/routes.ts';
import scheduleRoutes from './schedule/routes.ts';
import sessionsRoutes from './sessions/routes.ts';
import supersedeRoutes from './supersede/routes.ts';
import tracesRoutes from './traces/routes.ts';
import vaultRoutes from './vault/routes.ts';
import vectorRoutes from './vector/routes.ts';
import verifyRoutes from './verify/routes.ts';
import watcherRoutes from './watcher/routes.ts';

export const EXTENSION_ROUTES: Record<string, () => unknown[]> = {
  'ask': askRoutes,
  'canvas': canvasRoutes,
  'concepts': conceptsRoutes,
  'dashboard': dashboardRoutes,
  'export': exportRoutes,
  'federation': federationRoutes,
  'feed': feedRoutes,
  'fleet-log': fleetLogRoutes,
  'forum': forumRoutes,
  'indexer': indexerRoutes,
  'knowledge': knowledgeRoutes,
  'memory': memoryRoutes,
  'old-studio-compat': oldStudioCompatRoutes,
  'research': researchRoutes,
  'schedule': scheduleRoutes,
  'sessions': sessionsRoutes,
  'supersede': supersedeRoutes,
  'traces': tracesRoutes,
  'vault': vaultRoutes,
  'vector': vectorRoutes,
  'verify': verifyRoutes,
  'watcher': watcherRoutes,
};
