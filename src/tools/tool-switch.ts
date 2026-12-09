/**
 * MCP door to the tool switch (the Studio page Settings > MCP tools, PUT /api/settings/tools): oracle_tools lists the
 * tools with their on/off, switches some on or off, or sets the full list. Embedded it calls the shared function in
 * src/routes/settings/tools-apply.ts; in HTTP-proxy mode mcp-rest-map forwards it to GET /api/settings/tools and
 * POST /api/settings/tools/toggle, which call the same function. oracle_tools and the other always-on tools can never
 * be disabled through it, so an agent cannot lock itself out.
 */
import { changeTools, type ToolChangeRequest } from '@/routes/settings/tools-apply.ts';
import { serializeToolConfig } from '@/routes/settings/tools-config.ts';
import type { ToolResponse } from './types.ts';

const ACTIONS = ['list', 'enable', 'disable', 'set'] as const;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const reply = (payload: unknown, isError = false): ToolResponse => ({ content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }], ...(isError ? { isError: true } : {}) });

export const toolsToolDef = {
  name: 'oracle_tools',
  description: 'Switch this Oracle\'s own MCP tools on and off, like Studio Settings > MCP tools. action = list (groups, each tool on/off, config_path), enable / disable (tools = tool names or a group name such as "knowledge"; only those change, the rest stay as they are) or set (tools = the FULL list that should be on, everything else goes off). oracle_tools itself and the always-on tools (oracle_mcp_list_tools, oracle_mcp_call) can never be disabled: disable refuses them, and set keeps them on even when its list leaves them out (kept_on in the answer). Unknown names are refused with the list. The answer says what changed and that it takes effect on the next tools/list (hot reload), or that a restart is needed when ORACLE_TOOL_GROUPS_HOT_RELOAD=0. Same as GET /api/settings/tools and POST /api/settings/tools/toggle.',
  inputSchema: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: [...ACTIONS], description: 'list | enable | disable | set' },
      tools: { type: 'array', items: { type: 'string' }, description: 'tool names or group names (enable, disable); the full on-list (set)' },
    },
    required: ['action'],
  },
};

export async function handleTools(input: unknown): Promise<ToolResponse> {
  const args = isRecord(input) ? input : {};
  const action = args.action;
  if (typeof action !== 'string' || !(ACTIONS as readonly string[]).includes(action)) {
    return reply({ error: `action must be one of ${ACTIONS.join(', ')}` }, true);
  }
  if (action === 'list') return reply(serializeToolConfig());
  const tools = args.tools;
  if (!Array.isArray(tools) || !tools.every((name) => typeof name === 'string') || (action !== 'set' && tools.length === 0)) {
    return reply({ error: `${action} needs tools: a list of tool names or group names` }, true);
  }
  const request: ToolChangeRequest = action === 'enable' ? { enable: tools } : action === 'disable' ? { disable: tools } : { set: tools };
  const result = changeTools(request);
  if (result.ok) return reply(result.body);
  const { ok: _ok, status: _status, ...answer } = result;
  return reply(answer, true);
}
