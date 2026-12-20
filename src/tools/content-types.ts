/**
 * MCP doors to the content types (src/content-types/, src/routes/content-types/). Thin callers like ./tiers.ts: remote,
 * the MCP server forwards them through mcp-rest-map; embedded, the handler sends the same request to the same routes.
 */
import type { ToolResponse } from './types.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function api(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, mod] = await Promise.all([import('elysia'), import('../routes/content-types/routes.gen.ts')]);
    routes = new Elysia().use(mod.default);
  }
  return routes;
}

async function get(path: string, init: { method?: string; body?: unknown } = {}): Promise<ToolResponse> {
  const headers: Record<string, string> = { 'x-arra-client': 'mcp', ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}) };
  const res = await (await api()).handle(new Request(`http://arra.local${path}`, { method: init.method ?? 'GET', headers, ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}) }));
  return { content: [{ type: 'text', text: await res.text() }], ...(res.ok ? {} : { isError: true }) };
}

export const typeListToolDef = {
  name: 'oracle_type_list',
  description: 'The content types (every memory is a node of one type): key, label {en, th}, extends, default_tier, owner, origin (builtin | override | owner), source (definition file), node_count, and the resolved fields (name, kind, to, vocabulary, required, many, index, declared_in, inherited); plus `errors` of owner files in <data dir>/content-types/ that did not load. Same as GET /api/content-types.',
  inputSchema: { type: 'object', properties: {} },
};
export const handleTypeList = (): Promise<ToolResponse> => get('/api/content-types');

export const typeGetToolDef = {
  name: 'oracle_type_get',
  description: 'One content type, resolved: its own fields and the ones inherited from the types it extends (memory carries the provenance fields: said_by, said_at, source_ref, ...). Pass it before oracle_learn with `type` and `fields`. Same as GET /api/content-types/:key.',
  inputSchema: { type: 'object', properties: { key: { type: 'string', description: 'type key, e.g. "decision"' } }, required: ['key'] },
};
export function handleTypeGet(input: unknown): Promise<ToolResponse> | ToolResponse {
  const key = input && typeof input === 'object' ? (input as { key?: unknown }).key : undefined;
  if (typeof key !== 'string' || !key) return { content: [{ type: 'text', text: JSON.stringify({ error: 'oracle_type_get needs a key' }) }], isError: true };
  return get(`/api/content-types/${encodeURIComponent(key)}`);
}

export const typeSetToolDef = {
  name: 'oracle_type_set',
  description: 'Switch a content type on or off (reversible; nothing is deleted). Off: its folders no longer auto-fill, new notes of that type fall back like an unknown type, and oracle_learn refuses it; its existing notes keep the type and stay readable. `memory`, the base of every type, cannot be switched off. Same as PUT /api/content-types/:key with {enabled}.',
  inputSchema: { type: 'object', properties: { key: { type: 'string', description: 'type key, e.g. "organisation"' }, enabled: { type: 'boolean', description: 'false switches it off, true back on' } }, required: ['key', 'enabled'] },
};
export function handleTypeSet(input: unknown): Promise<ToolResponse> | ToolResponse {
  const { key, enabled } = (input && typeof input === 'object' ? input : {}) as { key?: unknown; enabled?: unknown };
  if (typeof key !== 'string' || !key || typeof enabled !== 'boolean') return { content: [{ type: 'text', text: JSON.stringify({ error: 'oracle_type_set needs a key and enabled (true or false)' }) }], isError: true };
  return get(`/api/content-types/${encodeURIComponent(key)}`, { method: 'PUT', body: { enabled } });
}
