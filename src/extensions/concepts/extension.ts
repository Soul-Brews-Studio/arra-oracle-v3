// Concept list across documents. ORACLE_DISABLE_EXTENSION=concepts unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'concepts', what: 'concept list across documents',
  routes: () => [(require('../../routes/concepts/index.ts') as typeof import('../../routes/concepts/index.ts')).conceptsRoutes] });
