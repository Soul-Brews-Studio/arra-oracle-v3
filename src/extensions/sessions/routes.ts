// The sessions extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import sessionsRoutes from '../../routes/sessions/routes.gen.ts';

export default () => [sessionsRoutes];
