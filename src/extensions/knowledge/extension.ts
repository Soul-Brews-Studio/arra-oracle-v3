// Learn, read, capture, reflect and the knowledge map. ORACLE_DISABLE_EXTENSION=knowledge unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'knowledge', what: 'learn, read, capture, reflect and the knowledge map',
  routes: () => [(require('../../routes/knowledge/index.ts') as typeof import('../../routes/knowledge/index.ts')).knowledgeRoutes] });
