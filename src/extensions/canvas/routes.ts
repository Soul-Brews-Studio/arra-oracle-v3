// The canvas extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { canvasRoutes } from '../../routes/canvas/index.ts';

export default () => [canvasRoutes];
