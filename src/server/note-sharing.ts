/**
 * Putting a note where paired oracles read it is the owner's: the one question for every way there is (src/tiers/sharing.ts says which writes do it).
 * Ask before anything is written.
 */
import { callerIsGuest } from '@/mcp/caller.ts';
import { callerMay } from '@/plugins/standing.ts';
import type { ToolResponse } from '@/tools/types.ts';
import { WITH_LISTED_ORIGINS, storeAdminDenied, type StoreAdminDenial } from './store-admin.ts';

const WHY = 'This puts a note into a tier that paired oracles read, which is for the owner of this server.';

/** Null when nothing is shared or the caller is the owner. No request: a tool call or a plugin's, judged by the standing it runs in. */
export function sharingDenied(shares: boolean, request?: Request, env: Record<string, string | undefined> = process.env): StoreAdminDenial | null {
  if (!shares) return null;
  if (request && !callerIsGuest()) {
    const denied = storeAdminDenied(request, env, request.method, WITH_LISTED_ORIGINS);
    return denied && { ...denied, error: `${WHY} ${denied.error}` };
  }
  return callerMay(false) ? null : { status: 403, error: `${WHY} It needs the master token.` };
}

/** The same as a tool's answer. */
export function sharingRefused(shares: boolean, request?: Request): ToolResponse | null {
  const denied = sharingDenied(shares, request);
  return denied && { content: [{ type: 'text', text: JSON.stringify({ success: false, error: denied.error }, null, 2) }], isError: true };
}
