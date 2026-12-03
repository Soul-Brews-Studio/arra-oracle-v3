// Memory save, recall, tiers and consolidation review. ORACLE_DISABLE_EXTENSION=memory unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'memory', what: 'memory save, recall, tiers and consolidation review',
  routes: () => [
    (require('../../routes/memory/index.ts') as typeof import('../../routes/memory/index.ts')).memoryRoutes,
  ] });
