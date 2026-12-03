// Saved canvases for the Studio canvas app. ORACLE_DISABLE_EXTENSION=canvas unmounts its routes (404).
import { defineExtension } from '../define.ts';
// The route module loads only when the server mounts it: search and the CLI import this registry for its
// hooks, and loading every route cluster there made an import cycle (watcher -> file-watcher service).

export default defineExtension({ name: 'canvas', what: 'saved canvases for the Studio canvas app', routes: () => [(require('../../routes/canvas/index.ts') as typeof import('../../routes/canvas/index.ts')).canvasRoutes] });
