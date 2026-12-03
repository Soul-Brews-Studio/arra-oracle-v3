// Research notes. ORACLE_DISABLE_EXTENSION=research unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'research', what: 'research notes', routes: () => [(require('../../routes/research/index.ts') as typeof import('../../routes/research/index.ts')).researchRoutes] });
