// The vault extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { vaultRoutes } from '../../routes/vault/index.ts';

export default () => [vaultRoutes];
