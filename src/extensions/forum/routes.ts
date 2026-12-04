// The forum extension's route modules. Imported only by src/extensions/routes.ts, which only the server imports.
import forumApi from '../../routes/forum/routes.gen.ts';

export default () => [forumApi];
