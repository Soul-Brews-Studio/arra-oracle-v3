// The old-studio-compat extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import oldStudioCompatRoutes from '../../routes/compat/routes.gen.ts';

export default () => [oldStudioCompatRoutes];
