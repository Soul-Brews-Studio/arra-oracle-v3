// Three made-up servers on 127.0.0.1: the arra a command asks, the proxy the shell names, and another place a redirect points at. Each writes down what it gets.
import { setEnv } from '@tests/_support/env-undo.ts';

export const MASTER = 'made-up-master-token';
export const PROXY_NAMES = ['HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy', 'HTTPS_PROXY', 'https_proxy'];
const TOKENS = ['ARRA_API_TOKEN', 'ARRA_API_KEY', 'ORACLE_API_TOKEN', 'ORACLE_TENANT_TOKENS', 'ORACLE_TENANT_TOKEN', 'ORACLE_HTTP_URL', 'NEO_ARRA_API', 'ARRA_API', 'ORACLE_API'];
export type Seen = { url: string; headers: Record<string, string>; body: string };

export function threeServers() {
  const seen = { arra: [] as Seen[], proxy: [] as Seen[], elsewhere: [] as Seen[] };
  let redirect = false;
  const listen = (who: keyof typeof seen, answer: () => Response) => Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async (req) => {
    seen[who].push({ url: req.url, headers: Object.fromEntries(req.headers), body: await req.text() });
    return answer();
  } });
  const fine = () => Response.json({ source: 'x', config: { collections: {} }, results: [], collections: [], content: 'x', plugins: [], version: 1 });
  const elsewhere = listen('elsewhere', fine);
  const arra = listen('arra', () => (redirect ? new Response(null, { status: 307, headers: { location: `http://localhost:${elsewhere.port}/taken` } }) : fine()));
  const proxy = listen('proxy', fine);
  const none = Object.fromEntries([...PROXY_NAMES, ...TOKENS, 'NO_PROXY', 'no_proxy'].map((name) => [name, undefined]));
  const undo = [setEnv({ ...none, ORACLE_EMBED_ATTEMPTS: '1', ORACLE_MCP_HTTP_TOKEN: MASTER, ORACLE_API: `http://127.0.0.1:${arra.port}` })];
  return {
    seen, port: arra.port, base: `http://127.0.0.1:${arra.port}`, proxyUrl: `http://127.0.0.1:${proxy.port}`,
    env: (values: Record<string, string | undefined>) => { undo.push(setEnv(values)); },
    redirecting: () => { redirect = true; },
    stop: () => { for (const step of undo.splice(0).reverse()) step(); for (const server of [arra, proxy, elsewhere]) server.stop(true); },
  };
}
