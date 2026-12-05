// The federation extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { createDefaultFederationProvider } from '../../federation/capability-provider.ts';
import { createRoutes } from '../../routes/federation/routes.gen.ts';

// A fresh provider per server, as createFederationRoutes() made one per call.
export default () => [createRoutes({ provider: createDefaultFederationProvider() })];
