/** What is the owner's, refused: the store admin's rule (store-admin.ts), and what the owner's own programs have to send. */
import { isAdminRequest } from '@/connect/identity.ts';
import { callerIsGuest } from '@/mcp/caller.ts';
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { privateTokenAccepted } from '@/middleware/private-token-mark.ts';
import { DEFAULT_TENANT_ID } from '@/middleware/tenant.ts';
import { callerMay } from '@/plugins/standing.ts';
import { showsSpaceCredential } from './index-run-rule.ts';
import { storeAdminDenied, type StoreAdminDenial } from './store-admin.ts';

type Env = Record<string, string | undefined>;

const HOW = ' The arra command line and an MCP client send ORACLE_MCP_HTTP_TOKEN (or ARRA_API_TOKEN, ARRA_API_KEY) of the environment they start in: set it there to the master token of this server.';
const NONE_SET = ' This server has no master token yet: set ORACLE_MCP_HTTP_TOKEN for it as well.';

/** Null for the owner; else why not. A login is told its own way (login-writes.ts). */
export function ownerWriteDenied(request: Request, env: Env = process.env): StoreAdminDenial | null {
  const denied = storeAdminDenied(request, env, 'POST');
  if (!denied || isAdminRequest(request, env)) return denied;
  const masterSet = !!configuredMcpHttpToken(env) || !!env.ARRA_API_KEY?.trim();
  return { status: denied.status, error: denied.error + HOW + (masterSet ? '' : NONE_SET) };
}

/** May the server write into the file of a note of `space` for this caller: the owner, or one that shows the space's own token? No request: a tool call or a plugin's work, judged by the standing it runs in. */
export function mayWriteNoteFile(space: string, request?: Request): boolean {
  if (request && !callerIsGuest()) return !ownerWriteDenied(request) || (space !== DEFAULT_TENANT_ID && showsSpaceCredential(request.headers, space));
  return callerMay(false) || privateTokenAccepted(space);
}
