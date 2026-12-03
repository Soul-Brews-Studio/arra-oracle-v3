// Export and import of documents, with job history. ORACLE_DISABLE_EXTENSION=export unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'export', what: 'export and import of documents, with job history', routes: () => [(require('../../routes/export/index.ts') as typeof import('../../routes/export/index.ts')).exportRoutes] });
