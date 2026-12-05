// The feed extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { feedRoutes } from '../../routes/feed/index.ts';

export default () => [feedRoutes];
