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

async function get(path: string): Promise<ToolResponse> {
  const res = await (await api()).handle(new Request(`http://arra.local${path}`, { headers: { 'x-arra-client': 'mcp' } }));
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
