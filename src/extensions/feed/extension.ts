// The activity feed: /api/feed. ORACLE_DISABLE_EXTENSION=feed unmounts it (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'feed', what: 'activity feed of events', routes: () => [(require('../../routes/feed/index.ts') as typeof import('../../routes/feed/index.ts')).feedRoutes] });
