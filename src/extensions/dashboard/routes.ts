// The dashboard extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import dashboardRoutes from '../../routes/dashboard/routes.gen.ts';

export default () => [dashboardRoutes];
