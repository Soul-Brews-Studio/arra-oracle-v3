// Endpoints the old Studio still calls. ORACLE_DISABLE_EXTENSION=old-studio-compat unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'old-studio-compat', what: 'endpoints the old Studio still calls',
  routes: () => [(require('../../routes/compat.ts') as typeof import('../../routes/compat.ts')).oldStudioCompatRoutes] });
