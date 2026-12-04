// The knowledge extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import { knowledgeRoutes } from '../../routes/knowledge/index.ts';

export default () => [knowledgeRoutes];
