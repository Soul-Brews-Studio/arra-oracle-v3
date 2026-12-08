/**
 * POST /api/plugins/indexes/action { action: list | add | remove | default, ...args }: the four index operations behind
 * one request, which is what the MCP tool oracle_plugin_index sends (it is one tool, so in HTTP-proxy mode one
 * route). Same rules and answers as the four routes above; the action itself is checked here.
 */
import { t } from 'elysia';
import { addIndex, removeIndex, setIncludeDefault } from '@/catalog/index-config.ts';
import { listIndexes } from '@/catalog/index-list.ts';
import { route } from '../route.ts';

export default route('POST /api/plugins/indexes/action', (app, path) => app.post(path, async ({ body, set }) => {
  const { action, include, ...rest } = (body ?? {}) as Record<string, unknown>;
  if (action === 'list') return listIndexes();
  const result = action === 'add' ? addIndex(rest)
    : action === 'remove' ? removeIndex(rest.name)
    : action === 'default' ? setIncludeDefault(include)
    : { ok: false as const, status: 400 as const, error: 'action must be list, add, remove or default' };
  if (!result.ok) { set.status = result.status; return { error: result.error }; }
  return result;
}, {
  body: t.Optional(t.Unknown()),
  detail: { tags: ['plugins'], menu: { group: 'hidden' }, summary: 'One request for the plugin index operations (the MCP tool)' },
}));
