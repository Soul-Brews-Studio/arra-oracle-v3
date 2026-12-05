// The verify extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import verifyRoutes from '../../routes/verify/routes.gen.ts';

export default () => [verifyRoutes];
