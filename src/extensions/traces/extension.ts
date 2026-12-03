// Discovery traces: create, link, chain, distill. ORACLE_DISABLE_EXTENSION=traces unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'traces', what: 'discovery traces: create, link, chain, distill', routes: () => [(require('../../routes/traces/index.ts') as typeof import('../../routes/traces/index.ts')).tracesApi] });
