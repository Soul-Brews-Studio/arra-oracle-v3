// The old-studio-compat extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { oldStudioCompatRoutes } from '../../routes/compat.ts';

export default () => [oldStudioCompatRoutes];
