/** DELETE /api/plugins/indexes/:name: take a registered index out of plugin-indexes.json. 404 when it is not there; 409 while ORACLE_PLUGIN_INDEX overrides the file. */
import { removeIndex } from '@/catalog/index-config.ts';
import { route } from '../route.ts';

export default route('DELETE /api/plugins/indexes/:name', (app, path) => app.delete(path, ({ params, set }) => {
  const result = removeIndex(params.name);
  if (!result.ok) { set.status = result.status; return { error: result.error }; }
  return result;
}, {
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Remove a registered plugin index' },
}));
