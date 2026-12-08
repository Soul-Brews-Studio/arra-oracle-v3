import { resolveToolNames, writeToolSelection } from './tools-apply.ts';
import { route } from '../route.ts';
import { serializeToolConfig, UpdateToolsBody } from './tools-config.ts';

export default route('PUT /api/settings/tools', (app, routePath) => app.put(routePath, ({ body, set }) => {
  // The name rules (aliases announced before validation, retired-alias notices, nothing half-applied) and the
  // file write live in tools-apply.ts, shared with POST /api/settings/tools/toggle and the MCP tool oracle_tools.
  const resolved = resolveToolNames(body.enabled_tools, false);
  if (!resolved.ok) {
    set.status = resolved.status;
    const { ok: _ok, status: _status, ...answer } = resolved;
    return answer;
  }
  writeToolSelection(resolved.names);
  return { success: true, ...serializeToolConfig() };
}, {
  body: UpdateToolsBody,
  detail: {
    tags: ['settings'],
    menu: { group: 'tools', path: '/tools/config', order: 120 },
    summary: 'Persist MCP tool enablement config',
  },
}));
