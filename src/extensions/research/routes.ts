// The research extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import researchRoutes from '../../routes/research/routes.gen.ts';

export default () => [researchRoutes];
