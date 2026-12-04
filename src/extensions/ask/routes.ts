// The ask extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { askRoutes } from '../../routes/ask/index.ts';

export default () => [askRoutes];
