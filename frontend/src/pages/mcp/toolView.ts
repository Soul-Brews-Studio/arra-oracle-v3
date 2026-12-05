// Pure view-model for the MCP tool browser and detail page. No DOM, no fetch.

export interface McpTool {
  name: string;
  description: string;
  inputSchema?: unknown;
  group?: string;
  readOnly?: boolean;
  enabledByDefault?: boolean;
  source?: 'core' | 'plugin';
  plugin?: string;
}

export type McpToolsResponse = { tools: McpTool[]; total: number };
export type McpToolSourceFilter = 'all' | 'plugin' | 'core';
export type McpToolFilterDefaults = { query: string; source: McpToolSourceFilter };

const SOURCE_FILTERS: McpToolSourceFilter[] = ['all', 'plugin', 'core'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** /api/mcp/tools answers `{success, data:{tools,total}}`; older servers answer `{tools,total}` bare. */
export function normalizeMcpTools(payload: unknown): McpToolsResponse {
  const row = isRecord(payload) && isRecord(payload.data) ? payload.data : payload;
  const tools = isRecord(row) && Array.isArray(row.tools)
    ? row.tools.filter((t): t is McpTool => isRecord(t) && typeof t.name === 'string')
      .map((t) => ({ ...t, description: typeof t.description === 'string' ? t.description : '' }))
    : [];
  const total = isRecord(row) && Number.isFinite(row.total) ? Number(row.total) : tools.length;
  return { tools, total };
}

export function groupLabel(tool: McpTool): string {
  return tool.group || (tool.plugin ? `plugin:${tool.plugin}` : 'mcp');
}

export function toolMode(tool: McpTool): string {
  if (tool.readOnly === true) return 'read-only';
  if (tool.readOnly === false) return 'write';
  return 'unspecified';
}

export function schemaText(tool: McpTool): string {
  return JSON.stringify(tool.inputSchema ?? {}, null, 2);
}

export function sourceKind(tool: McpTool): Exclude<McpToolSourceFilter, 'all'> {
  return tool.source === 'plugin' || Boolean(tool.plugin) ? 'plugin' : 'core';
}

export function mcpToolSourceLabel(tool: McpTool): string {
  if (sourceKind(tool) === 'plugin') return tool.plugin ? `plugin:${tool.plugin}` : 'plugin';
  return 'core';
}

/** Detail page label: keeps an explicit non-plugin `source` string as-is. */
export function toolDetailSource(tool: McpTool): string {
  if (tool.source === 'plugin' || tool.plugin) return tool.plugin ? `plugin:${tool.plugin}` : 'plugin';
  return tool.source ?? 'core';
}

export function mcpToolSourceCounts(tools: McpTool[]): Record<'plugin' | 'core', number> {
  const counts = { plugin: 0, core: 0 };
  for (const tool of tools) counts[sourceKind(tool)] += 1;
  return counts;
}

export function filterMcpTools(tools: McpTool[], query: string, source: McpToolSourceFilter): McpTool[] {
  const q = query.trim().toLowerCase();
  return tools.filter((tool) => {
    if (source !== 'all' && sourceKind(tool) !== source) return false;
    if (!q) return true;
    const text = [tool.name, tool.description, groupLabel(tool), toolMode(tool), mcpToolSourceLabel(tool)];
    return text.join(' ').toLowerCase().includes(q);
  });
}

export function isSourceFilter(value: string | null): value is McpToolSourceFilter {
  return SOURCE_FILTERS.includes(value as McpToolSourceFilter);
}

export function mcpToolFiltersFromSearch(search = ''): McpToolFilterDefaults {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const source = params.get('source');
  return { query: params.get('q') ?? params.get('query') ?? '', source: isSourceFilter(source) ? source : 'all' };
}

// ── Route paths (shareable URLs) ──

export function mcpToolPath(name: string): string {
  return `/tools/mcp/${encodeURIComponent(name)}`;
}

export function mcpToolsPath(filters: { q?: string; source?: string } = {}): string {
  const params = new URLSearchParams();
  const q = filters.q?.trim();
  const source = filters.source?.trim();
  if (q) params.set('q', q);
  if (source && source !== 'all') params.set('source', source);
  const query = params.toString();
  return query ? `/tools/mcp?${query}` : '/tools/mcp';
}

export function toolBrowserReturnPath(tool?: McpTool | null): string {
  if (!tool) return '/tools/mcp';
  if (sourceKind(tool) === 'plugin') return mcpToolsPath({ q: tool.plugin ?? tool.name, source: 'plugin' });
  return mcpToolsPath({ q: tool.name, source: 'core' });
}

/** Route params arrive percent-encoded on some routers; decode defensively. */
export function routeToolName(value?: string): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
