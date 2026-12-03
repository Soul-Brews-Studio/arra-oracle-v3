// Vector search, collections, providers, config and indexing. ORACLE_DISABLE_EXTENSION=vector unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'vector', what: 'vector search, collections, providers, config and indexing',
  routes: () => [
    (require('../../routes/vector/index.ts') as typeof import('../../routes/vector/index.ts')).vectorRoutes,
    (require('../../routes/vector/config-api.ts') as typeof import('../../routes/vector/config-api.ts')).vectorConfigApiRoutes,
  ] });
