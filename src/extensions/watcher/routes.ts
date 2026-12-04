// The watcher extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import watcherRoutes from '../../routes/watcher/routes.gen.ts';

export default () => [watcherRoutes];
