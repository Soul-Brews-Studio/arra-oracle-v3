/** Who may write what is the owner's: a store admin (store-admin.ts), and one who has nothing but a login sends it from Studio's own page. */
import { ownPageRefusal } from '@/connect/cross-site.ts';
import { isAdminRequest } from '@/connect/identity.ts';
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { storeAdminDenied, type StoreAdminDenial } from './store-admin.ts';

type Env = Record<string, string | undefined>;

const HOW = ' The arra command line and an MCP client send ORACLE_MCP_HTTP_TOKEN (or ARRA_API_TOKEN, ARRA_API_KEY) of the environment they start in: set it there to the master token of this server.';
const NONE_SET = ' This server has no master token yet: set ORACLE_MCP_HTTP_TOKEN for it as well.';

/** Null for the owner; else why not, and what the owner's own programs have to send. */
export function ownerWriteDenied(request: Request, env: Env = process.env): StoreAdminDenial | null {
  let denied = storeAdminDenied(request, env, 'POST');
  if (!denied && !holdsMasterToken(request.headers, env) && isAdminRequest(request, env)) {
    const refused = ownPageRefusal(request);
    denied = refused ? { status: 403, error: refused } : null;
  }
  if (!denied) return null;
  const masterSet = !!configuredMcpHttpToken(env) || !!env.ARRA_API_KEY?.trim();
  return { status: denied.status, error: denied.error + HOW + (masterSet ? '' : NONE_SET) };
}
