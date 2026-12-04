// The indexer extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import indexerRoutes from '../../routes/indexer/routes.gen.ts';

export default () => [indexerRoutes];
