// The export extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import exportRoutes from '../../routes/export/routes.gen.ts';

export default () => [exportRoutes];
