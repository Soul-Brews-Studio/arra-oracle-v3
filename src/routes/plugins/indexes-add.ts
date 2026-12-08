/**
 * POST /api/plugins/indexes { name, url, tokenEnv? }: register a plugin index in <data dir>/plugin-indexes.json.
 * 400 for a bad name or url, or any field other than those three (a `token` is refused: only the NAME of an environment
 * variable is accepted); 409 for a name or url already registered, or while ORACLE_PLUGIN_INDEX overrides the file.
 */
import { t } from 'elysia';
import { addIndex } from '@/catalog/index-config.ts';
import { route } from '../route.ts';

export default route('POST /api/plugins/indexes', (app, path) => app.post(path, ({ body, set }) => {
  const result = addIndex(body);
  if (!result.ok) { set.status = result.status; return { error: result.error }; }
  return result;
}, {
  body: t.Optional(t.Unknown()),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Register a plugin index (name, url, optional tokenEnv name)' },
}));
