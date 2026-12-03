// Schedule entries: /api/schedule/*. ORACLE_DISABLE_EXTENSION=schedule unmounts them (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'schedule', what: 'schedule entries and the schedule markdown', routes: () => [(require('../../routes/schedule/index.ts') as typeof import('../../routes/schedule/index.ts')).scheduleApi] });
