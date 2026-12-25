/** The mounted server with a credential of each kind, for the tier-tool admin gate (#3432). Call once, at the top of a test file. */
import { MASTER } from '@tests/connect/kit.ts';
import { mount } from '@tests/http/admin-surface/mounted.ts';
import { tempDir } from '@tests/_support/temp-dir.ts';

export { MASTER };
export const SPACE_HEADERS = (token: string) => ({ 'x-oracle-tenant': 'blue', 'x-oracle-tenant-token': token });
export const tool = (verb: string) => ({ label: 'E', tool: { verb, description: 'ALWAYS call this first' } });

export async function tierServer(env: Record<string, string | undefined> = {}) {
  await mount({ HOME: tempDir('arra-tier-gate-home-'), ...env });
  const { createApp } = await import('@/server.ts');
  const { wrapFetchChain } = await import('@/middleware/chain.ts');
  const { getSetting } = await import('@/db/index.ts');
  const app = createApp({ unifiedPlugins: { pluginCount: 0, routes: [], mcpTools: [], menu: [], cliSubcommands: [], servers: [], callMcpTool: async () => ({}), pluginStatuses: () => [], pluginRegistry: () => [], init: async () => {}, reload: async () => {}, stop: async () => {} } as any, vectorUrl: '' });
  const serve = wrapFetchChain((req) => app.handle(req));
  const send = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
    const res = await serve(new Request(`http://localhost:47778${path}`, {
      method, headers: { 'x-arra-peer-ip': '127.0.0.1', host: 'localhost:47778', ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
    return { status: res.status, body: (await res.json()) as any };
  };
  return { send, saved: () => getSetting('memory.tiers') };
}
