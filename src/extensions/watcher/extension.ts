// File watcher status and control. ORACLE_DISABLE_EXTENSION=watcher unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'watcher', what: 'file watcher status and control', routes: () => [(require('../../routes/watcher/index.ts') as typeof import('../../routes/watcher/index.ts')).watcherRoutes] });
