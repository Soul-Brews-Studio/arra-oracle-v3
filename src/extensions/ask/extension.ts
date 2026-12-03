// Question answering over the documents. ORACLE_DISABLE_EXTENSION=ask unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it (see src/extensions/watcher/extension.ts).

export default defineExtension({ name: 'ask', what: 'question answering over the documents',
  routes: () => [(require('../../routes/ask/index.ts') as typeof import('../../routes/ask/index.ts')).askRoutes] });
