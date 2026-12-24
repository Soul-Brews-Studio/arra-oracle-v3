// A made-up plugin with its own process and a proxy, both of which say what they were asked, and a second address that must never be asked.
import { join } from 'node:path';
import { loadUnifiedPlugins } from '@/plugins/unified-loader.ts';
import { stopUnifiedPluginServers } from '@/plugins/unified-server.ts';
import { createApp } from '@/server.ts';
import { setEnv } from '@tests/_support/env-undo.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';
import { enablePluginServers } from '@tests/helpers/plugin-servers.ts';
import { pluginDir } from '@tests/plugins/_fixtures.ts';

export const TOKENS = { ORACLE_MCP_HTTP_TOKEN: 'zz-master', ARRA_API_KEY: undefined, ARRA_API_TOKEN: undefined, ORACLE_TENANT_TOKENS: 'zz-space=zz-space-token', ORACLE_TENANT_API_KEYS: undefined, ORACLE_TENANT_TOKEN: 'zz-space-token', ORACLE_API_TOKEN: 'zz-old-name', ORACLE_SESSION_SECRET: 'zz-signs-sessions', ARRA_ADMIN_LOGINS: undefined, ORACLE_PRIVATE_SPACES: undefined };
const SAYS = `(req) => { const u = new URL(req.url); const to = u.searchParams.get('to'); if (to) return new Response(null, { status: Number(u.searchParams.get('status')), headers: { location: to } }); return Response.json({ path: u.pathname, search: u.search, headers: Object.fromEntries(req.headers), env: Object.keys(process.env).filter((k) => /^(ORACLE|ARRA)_.*(TOKEN|API_KEY|SECRET)/.test(k)) }); }`;
export interface Said { path: string; search: string; headers: Record<string, string>; env: string[] }

export async function upstreamKit() {
  const root = tempDir('zz-upstream-');
  const strayHits: string[] = [];
  const stray = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (req) => { strayHits.push(req.url); return new Response('stray'); } });
  const target = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: eval(SAYS) });
  const restoreServers = enablePluginServers();
  const undo = setEnv({ ...TOKENS, ZZ_UP: `http://127.0.0.1:${target.port}/base` });
  const dir = pluginDir(root, 'zz-up', {
    server: { command: 'bun', args: ['server.ts'], autostart: false },
    proxy: [{ path: '/api/zz-up/via', targetEnv: 'ZZ_UP', stripPrefix: true }],
  });
  await Bun.write(join(dir, 'server.ts'), `Bun.serve({ port: Number(process.env.PORT), hostname: '127.0.0.1', fetch: ${SAYS} });\n`);
  const runtime = await loadUnifiedPlugins({ dirs: [root] });
  const app = createApp({ unifiedPlugins: runtime });
  return {
    stray: `127.0.0.1:${stray.port}`,
    strayHits,
    ask: (path: string, headers: Record<string, string> = {}, method = 'GET') => app.handle(new Request(`http://localhost${path}`, { method, headers, ...(method === 'POST' && { body: '{}' }) })),
    close: async () => { await stopUnifiedPluginServers(runtime.servers); undo(); restoreServers(); await stray.stop(true); await target.stop(true); },
  };
}
