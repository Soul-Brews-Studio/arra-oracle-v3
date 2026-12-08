/**
 * GET /api/plugins/indexes: the plugin indexes in force, in precedence order, each with its name, url (no credentials,
 * query or fragment), where it came from (`source`: env, file or default), `private` (it has a tokenEnv), how it fared
 * (`from`), the entries it listed (`count`) and `fetchedAt`. Never a token or a tokenEnv value. `override` names the
 * env variable when it is set and the file is therefore ignored. src/catalog/index-list.ts.
 */
import { listIndexes } from '@/catalog/index-list.ts';
import { route } from '../route.ts';

export default route('GET /api/plugins/indexes', (app, path) => app.get(path, () => listIndexes(), {
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'The plugin indexes in force (name, url, private, state, count)' },
}));
