// GET /api/mcp/tools — the MCP tool catalogue (name, description, inputSchema, group, source).
// Same-origin `${API_BASE}/mcp/tools` like oracle.ts; the server 308s to /api/v1/mcp/tools
// and wraps the payload in {success, data}.
import { API_BASE } from './oracle';
import { normalizeMcpTools, type McpToolsResponse } from '../pages/mcp/toolView';

export type { McpTool, McpToolsResponse } from '../pages/mcp/toolView';

export async function fetchMcpTools(): Promise<McpToolsResponse> {
  const res = await fetch(`${API_BASE}/mcp/tools`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`MCP tools returned ${res.status}`);
  return normalizeMcpTools(await res.json());
}
