// The traces extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import tracesApi from '../../routes/traces/routes.gen.ts';

export default () => [tracesApi];
