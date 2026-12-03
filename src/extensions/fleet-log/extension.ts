// The fleet message log: search and threads. ORACLE_DISABLE_EXTENSION=fleet-log unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'fleet-log', what: 'the fleet message log: search and threads', routes: () => [(require('../../routes/fleet-log/index.ts') as typeof import('../../routes/fleet-log/index.ts')).createFleetLogRoutes()] });
