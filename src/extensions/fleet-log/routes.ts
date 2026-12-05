// The fleet-log extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import fleetLogRoutes from '../../routes/fleet-log/routes.gen.ts';

export default () => [fleetLogRoutes];
