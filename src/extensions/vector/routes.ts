// The vector extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { vectorProxyEndpoint } from '../../routes/vector/proxy.ts';
import vectorRoutes from '../../routes/vector/routes.gen.ts';

// Widened first: an array literal holding the 41-route app beside another Elysia type makes tsc compare the two
// structurally and stop with TS2589 (type instantiation is excessively deep).
const vectorApi: unknown = vectorRoutes;

export default (): unknown[] => [vectorProxyEndpoint, vectorApi];
