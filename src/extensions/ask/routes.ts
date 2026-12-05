// The ask extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import askRoutes from '../../routes/ask/routes.gen.ts';

export default () => [askRoutes];
