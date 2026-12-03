// Indexer control: start, stop, scan, reindex, progress. ORACLE_DISABLE_EXTENSION=indexer unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'indexer', what: 'indexer control: start, stop, scan, reindex, progress',
  routes: () => [
    (require('../../routes/indexer/index.ts') as typeof import('../../routes/indexer/index.ts')).indexerRoutes,
  ] });
