// The fleet-log extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { createFleetLogRoutes } from '../../routes/fleet-log/index.ts';

export default () => [createFleetLogRoutes()];
