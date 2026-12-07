/**
 * MCP door to the vector config (docs/design/plugin-embedder-vector.md, step 1): an Oracle can read which engine and
 * embedding model each collection uses, change one, and test it, the way a person does over HTTP. Thin callers like
 * ./menu.ts: in HTTP-proxy mode mcp-rest-map forwards them to /api/vector/config*; embedded, the handler sends the same
 * request to the same routes in-process, so the rules that run are always the routes' (src/routes/vector/).
 */
import type { ToolResponse } from './types.ts';

type Handle = { handle(request: Request): Promise<Response> };
let routes: Handle | null = null;

async function vectorApi(): Promise<Handle> {
  if (!routes) {
    const [{ Elysia }, get, update, test] = await Promise.all([
      import('elysia'),
      import('../routes/vector/config-get.ts'),
      import('../routes/vector/config-collection-update.ts'),
      import('../routes/vector/config-collection-test.ts'),
    ]);
    routes = new Elysia().use(get.default).use(update.default).use(test.default);
  }
  return routes;
}

async function call(method: 'GET' | 'PUT' | 'POST', path: string, body?: unknown): Promise<ToolResponse> {
  const res = await (await vectorApi()).handle(new Request(`http://arra.local${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }));
  const text = await res.text();
  return { content: [{ type: 'text', text }], ...(res.ok ? {} : { isError: true }) };
}

const collectionArg = { type: 'string', description: 'collection key, e.g. "bge-m3" (see oracle_vector_config)' };
const ADAPTERS = ['sqlite-vec', 'lancedb', 'qdrant', 'cloudflare-vectorize', 'chroma', 'turbovec', 'proxy'];

export const vectorConfigToolDef = {
  name: 'oracle_vector_config',
  description: 'The vector search setup: every collection with its engine (adapter), embedding model, provider, endpoint, on/off, which one is primary, and its health. Change one with oracle_vector_set, check one with oracle_vector_test. Same as GET /api/vector/config.',
  inputSchema: { type: 'object', properties: {} },
};

export const vectorSetToolDef = {
  name: 'oracle_vector_set',
  description: `Change one vector collection and reload the stores: its engine (adapter: ${ADAPTERS.join(', ')}; "proxy" = any engine over HTTP speaking vector-proxy-v1 at endpoint), model, provider, endpoint, enabled, or primary=true to make it the one search uses first. Only the fields you send change. Changing model or provider does not re-embed old vectors: reindex that collection. Same as PUT /api/vector/config/:collection.`,
  inputSchema: {
    type: 'object',
    properties: {
      collection: collectionArg,
      adapter: { type: 'string', enum: ADAPTERS },
      model: { type: 'string', description: 'embedding model, e.g. bge-m3' },
      provider: { type: 'string', description: 'embedding provider, e.g. ollama' },
      endpoint: { type: 'string', description: 'engine URL for adapter "proxy" (or qdrant/chroma)' },
      enabled: { type: 'boolean' },
      primary: { type: 'boolean', description: 'true: search uses this collection first' },
    },
    required: ['collection'],
  },
};

export const vectorTestToolDef = {
  name: 'oracle_vector_test',
  description: 'Test one vector collection: can its engine be reached, does its index exist, how many vectors. Run it after oracle_vector_set. Same as POST /api/vector/config/:collection/test.',
  inputSchema: { type: 'object', properties: { collection: collectionArg }, required: ['collection'] },
};

const nameOf = (input: unknown): string => {
  const c = (input as { collection?: unknown } | null)?.collection;
  return typeof c === 'string' ? c.trim() : '';
};
const missing = (): ToolResponse => ({ content: [{ type: 'text', text: '{"error":"collection is required"}' }], isError: true });

export async function handleVectorConfig(): Promise<ToolResponse> {
  return call('GET', '/api/vector/config');
}

export async function handleVectorSet(input: unknown): Promise<ToolResponse> {
  const collection = nameOf(input);
  if (!collection) return missing();
  const { collection: _c, ...update } = (input ?? {}) as Record<string, unknown>;
  return call('PUT', `/api/vector/config/${encodeURIComponent(collection)}`, update);
}

export async function handleVectorTest(input: unknown): Promise<ToolResponse> {
  const collection = nameOf(input);
  if (!collection) return missing();
  return call('POST', `/api/vector/config/${encodeURIComponent(collection)}/test`);
}
