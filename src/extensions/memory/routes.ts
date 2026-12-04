// The memory extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { memoryRoutes } from '../../routes/memory/index.ts';

export default () => [memoryRoutes];
