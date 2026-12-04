// The vector extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { vectorRoutes } from '../../routes/vector/index.ts';
import { vectorConfigApiRoutes } from '../../routes/vector/config-api.ts';

export default () => [vectorRoutes, vectorConfigApiRoutes];
