// The supersede extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { supersedeRoutes } from '../../routes/supersede/index.ts';

export default () => [supersedeRoutes];
