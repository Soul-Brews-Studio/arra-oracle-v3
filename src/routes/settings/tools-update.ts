import fs from 'fs';
import path from 'path';
import { ALL_TOOL_NAMES, normalizeToolName, resolveToolConfigSource } from '../../config/tool-groups.ts';
import { warnDeprecatedAlias } from '../../config/tool-alias-warn.ts';
import { retiredAliasNotice } from '../../mcp/aliases.ts';
import { route } from '../route.ts';
import { ALL_TOOL_LIST, readExistingConfig, repoRoot, serializeToolConfig, UpdateToolsBody } from './tools-config.ts';

export default route('PUT /api/settings/tools', (app, routePath) => app.put(routePath, ({ body, set }) => {
  // Announce BEFORE validation, so a body that also carries an unknown tool still tells
  // the caller about its retired names rather than 400-ing with that half of the story
  // missing. Unguarded on purpose: every PUT is a fresh operator action, unlike the polled
  // config file.
  for (const name of body.enabled_tools) warnDeprecatedAlias(name);
  const normalized = Array.from(new Set(body.enabled_tools.map(normalizeToolName)));
  const unknown = normalized.filter((name) => !ALL_TOOL_NAMES.has(name));
  if (unknown.length) {
    set.status = 400;
    // A retired alias is "unknown" now, so say which one and what replaced it. Without
    // this the operator gets a bare 400 for a name that worked last release (#2824).
    const retired = unknown.map((name) => retiredAliasNotice(name)).filter((n): n is string => n !== null);
    return retired.length
      ? { error: 'Unknown MCP tools', unknown, notices: retired }
      : { error: 'Unknown MCP tools', unknown };
  }

  const filePath = resolveToolConfigSource(repoRoot()).path;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const { allowed_tools: _dead, ...existing } = readExistingConfig(filePath);
  const selected = new Set(normalized);
  const next = {
    ...existing,
    // BOTH sides are required. `enabled_tools` is additive in
    // getEnabledToolNames, so an allow-list only becomes exclusive once its
    // complement lands in `disabled_tools`. The old `allowed_tools` key this
    // endpoint used to write is not a key the loader reads at all — it is
    // dropped here rather than left behind looking authoritative. (#2822)
    enabled_tools: ALL_TOOL_LIST.filter((name) => selected.has(name)),
    disabled_tools: ALL_TOOL_LIST.filter((name) => !selected.has(name)),
  };
  fs.writeFileSync(filePath, JSON.stringify(next, null, 2) + '\n');
  return { success: true, ...serializeToolConfig() };
}, {
  body: UpdateToolsBody,
  detail: {
    tags: ['settings'],
    menu: { group: 'tools', path: '/tools/config', order: 120 },
    summary: 'Persist MCP tool enablement config',
  },
}));
