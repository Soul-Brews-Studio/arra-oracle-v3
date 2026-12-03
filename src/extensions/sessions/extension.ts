// Agent session lists and summaries. ORACLE_DISABLE_EXTENSION=sessions unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'sessions', what: 'agent session lists and summaries',
  routes: () => [(require('../../routes/sessions/index.ts') as typeof import('../../routes/sessions/index.ts')).sessionsRoutes] });
