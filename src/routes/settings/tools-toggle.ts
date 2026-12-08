import { t } from 'elysia';
import { route } from '../route.ts';
import { changeTools } from './tools-apply.ts';

/**
 * POST /api/settings/tools/toggle { enable?, disable?, set? }: switch some MCP tools (names, or a group name such as
 * "knowledge") on or off and keep the rest as they are, or `set` the full list. The merge rules are tools-apply.ts's,
 * the same ones the MCP tool oracle_tools runs; the always-on tools can never be disabled here.
 */
export default route('POST /api/settings/tools/toggle', (app, path) => app.post(path, ({ body, set }) => {
  const result = changeTools(body);
  if (result.ok) return result.body;
  set.status = result.status;
  const { ok: _ok, status: _status, ...answer } = result;
  return answer;
}, {
  body: t.Object({
    enable: t.Optional(t.Array(t.String())),
    disable: t.Optional(t.Array(t.String())),
    set: t.Optional(t.Array(t.String())),
  }),
  detail: { tags: ['settings'], menu: { group: 'hidden' }, summary: 'Switch MCP tools on or off without sending the full list' },
}));
