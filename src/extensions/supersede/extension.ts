// Marks a document as superseded by another, and the chains. ORACLE_DISABLE_EXTENSION=supersede unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'supersede', what: 'marks a document as superseded by another, and the chains', routes: () => [(require('../../routes/supersede/index.ts') as typeof import('../../routes/supersede/index.ts')).supersedeRoutes] });
