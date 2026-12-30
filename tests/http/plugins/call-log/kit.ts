// The real server with a made-up plugin whose handlers answer 200, answer 400, throw and hang, and the lines the console got.
import { wrapFetchChain } from '@/middleware/chain.ts';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { createApp } from '@/server.ts';
import { consoleOf } from '@tests/_support/console-capture.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

export const WORD = 'zzsecretword';
const NONE = { ARRA_API_TOKEN: undefined, ARRA_API_KEY: undefined, ORACLE_MCP_HTTP_TOKEN: undefined, ARRA_ADMIN_LOGINS: undefined, ORACLE_PRIVATE_SPACES: undefined, ORACLE_TENANT_TOKENS: undefined, LOG_FORMAT: undefined, ORACLE_DISABLE_MIDDLEWARE: undefined };
const ENTRY = `export const fine = () => ({ ok: true, body: { fine: true } });
export const bad = () => ({ ok: false, status: 400, error: 'no' });
export const breaks = () => { throw new Error('broke'); };
export const hangs = () => new Promise(() => {});
export const asks = async (ctx) => ({ ok: true, body: { got: await ctx.host.plugins.call('zz-other', 'fine', { q: '${WORD}' }) } });
`;

export async function logKit(env: Record<string, string | undefined> = {}) {
  const root = tempDir('zz-call-log-');
  const undo = setEnv({ ...NONE, ...env });
  pluginDir(root, 'zz-other', {}, ENTRY);
  pluginDir(root, 'zz-log', {
    depends: ['zz-other'], host: { needs: ['plugins'] },
    apiRoutes: [
      ...['fine', 'bad', 'breaks', 'asks'].map((handler) => ({ path: `/api/zz-log/${handler}`, methods: ['POST'], handler })),
      { path: '/api/zz-log/hangs', methods: ['POST'], handler: 'hangs', timeoutMs: 20 },
      { path: '/api/zz-log/note/:id', methods: ['GET'], handler: 'fine' },
      { path: '/api/zz-log/closed/:id', methods: ['GET'], handler: 'fine', masterOnly: true },
    ],
    proxy: [{ path: '/api/zz-log/via', targetEnv: 'ZZ_NOT_SET' }],
    server: { command: 'bun', autostart: false },
    mcpTools: ['fine', 'bad', 'breaks'].map((handler) => ({ name: `oracle_zz_${handler}`, description: 'made up', inputSchema: { type: 'object' }, handler })),
  }, ENTRY);
  const runtime = await loadUnifiedPlugins({ dirs: [root] });
  const app = createApp({ unifiedPlugins: runtime });
  const fetchAll = wrapFetchChain((request) => app.fetch(request));
  return {
    root, runtime, close: undo,
    /** Every line of a request; the time, the request id and the machine's name are cut off. */
    lines: async (method: string, path: string, headers: Record<string, string> = {}) => {
      const said = await consoleOf(() => fetchAll(new Request(`http://localhost${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' && { body: JSON.stringify({ q: WORD }) }) })));
      return tidy(said);
    },
  };
}
export const tidy = (said: string) => said.split('\n').filter(Boolean).map((line) => line.replace(/ [\d.]+ms \[[^\]]*\] \[[^\]]*\]/, ''));
