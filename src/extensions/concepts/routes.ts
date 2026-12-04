// The concepts extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import conceptsRoutes from '../../routes/concepts/routes.gen.ts';

export default () => [conceptsRoutes];
