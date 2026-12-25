// The vector extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import vectorApi from '@/routes/vector/index.ts';

// Widened: an array literal holding this app beside another Elysia type makes tsc compare the two
// structurally and stop with TS2589 (type instantiation is excessively deep).
const api: unknown = vectorApi;

export default (): unknown[] => [api];
