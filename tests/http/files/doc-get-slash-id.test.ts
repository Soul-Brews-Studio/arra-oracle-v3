import { afterAll, beforeAll, expect, test } from 'bun:test';
import { json, tierHarness } from '../tiers/_harness.ts';

const ID = 'resonance_github.com/org/some-oracle/ψ/memory/resonance/oracle_0__chunk_0';
let h: Awaited<ReturnType<typeof tierHarness>>;
let fetchApi: (path: string) => Promise<Response>;

beforeAll(async () => {
  h = await tierHarness('doc-slash');
  h.addDoc({ id: ID, sourceFile: 'ψ/memory/resonance/oracle_0.md', content: 'slash id body' });
  const { createApp } = await import('@/server.ts');
  const { createApiVersionedFetch } = await import('@/middleware/api-version.ts');
  const rt = { pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [],
    callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [],
    init: async () => {}, reload: async () => {}, stop: async () => {} } as any;
  const app = createApp({ unifiedPlugins: rt, dataDir: h.root, vectorUrl: '' });
  const f = createApiVersionedFetch((r) => app.handle(r));
  fetchApi = (path) => Promise.resolve(f(new Request(`http://local${path}`, { headers: { accept: 'application/json' } })));
});
afterAll(() => h.restore());

test('GET /api/v1/doc/<encodeURIComponent(id)> finds an id with slashes and psi', async () => {
  const res = await fetchApi(`/api/v1/doc/${encodeURIComponent(ID)}`);
  expect(res.status).toBe(200);
  expect(await json(res)).toMatchObject({ id: ID, content: 'slash id body' });
});
