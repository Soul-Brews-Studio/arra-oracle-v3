// Forum threads: /api/threads and /api/thread/*. ORACLE_DISABLE_EXTENSION=forum unmounts them (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'forum', what: 'discussion threads between oracles and people', routes: () => [(require('../../routes/forum/index.ts') as typeof import('../../routes/forum/index.ts')).forumApi] });
