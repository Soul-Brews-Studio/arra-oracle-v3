// Checks indexed documents against their files. ORACLE_DISABLE_EXTENSION=verify unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'verify', what: 'checks indexed documents against their files', routes: () => [(require('../../routes/verify/index.ts') as typeof import('../../routes/verify/index.ts')).verifyRoutes] });
