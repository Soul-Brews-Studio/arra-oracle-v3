// The federation extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { createFederationRoutes } from '../../routes/federation/index.ts';

export default () => [createFederationRoutes()];
