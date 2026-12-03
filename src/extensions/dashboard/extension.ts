// Dashboard summary, activity and growth. ORACLE_DISABLE_EXTENSION=dashboard unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'dashboard', what: 'dashboard summary, activity and growth',
  routes: () => [(require('../../routes/dashboard/index.ts') as typeof import('../../routes/dashboard/index.ts')).dashboardRoutes] });
