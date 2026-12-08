/** PUT /api/plugins/indexes/default { include: boolean }: whether the public default index is appended after the registered ones (includeDefault). 409 while ORACLE_PLUGIN_INDEX overrides the file. */
import { t } from 'elysia';
import { setIncludeDefault } from '@/catalog/index-config.ts';
import { route } from '../route.ts';

export default route('PUT /api/plugins/indexes/default', (app, path) => app.put(path, ({ body, set }) => {
  const result = setIncludeDefault((body as { include?: unknown } | undefined)?.include);
  if (!result.ok) { set.status = result.status; return { error: result.error }; }
  return result;
}, {
  body: t.Optional(t.Unknown()),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'Include the public default plugin index or not' },
}));
