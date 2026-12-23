/**
 * Shared by the passkey routes (passkey-*.ts): sign in to this arra with a passkey (fingerprint, face,
 * security key).
 *
 *   GET    /api/auth/passkeys                    the enrolled passkeys (no secrets: public keys only)
 *   GET    /api/auth/passkey/setup-code          a one-time 8-digit code; ONLY a direct localhost request
 *                                                (not one forwarded by tailscale serve) gets one
 *   POST   /api/auth/passkey/register/options    { setupCode? }      who may: passkeyRefusal below
 *   POST   /api/auth/passkey/register/verify     { response, label?, setupCode? }      asked again
 *   POST   /api/auth/passkey/login/options       anyone may ask; only an enrolled passkey can answer
 *   POST   /api/auth/passkey/login/verify        { response } -> sets the same oracle_session cookie as /login
 *   DELETE /api/auth/passkeys/:id                who may: passkeyRefusal below
 */
import { checkSetupCode, listPasskeys } from '@/auth/passkey-store.ts';
import { PasskeyError } from '@/auth/passkey.ts';
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { PORT } from '@/config.ts';
import { crossOriginRefusal } from '@/connect/cross-site.ts';
import { peerIp } from '@/arra/net.ts';
import { getScopedSetting } from '@/db/scoped-settings.ts';
import { configuredMcpHttpToken } from '@/mcp/http-auth.ts';
import { holdsMasterToken, sharedMasterValue } from '@/middleware/all-spaces.ts';
import { noCredentialsConfigured, storeAdminDenied } from '@/server/store-admin.ts';

export const detail = (summary: string) => ({ tags: ['auth'], menu: { group: 'hidden' as const }, summary });

/** A request from this machine that no proxy forwarded and no other site's page sent: the owner at the keyboard. */
export function isDirectLocal(server: any, request: Request): boolean {
  if (request.headers.get('x-forwarded-for') || request.headers.get('tailscale-user-login')) return false;
  if (crossOriginRefusal(request)) return false; // a page from another origin, open in this machine's browser, is not the owner
  const host = request.headers.get('host')?.trim();
  if (host && !isLoopbackBase(`http://${host}`)) return false; // DNS rebinding: a page's own name, not localhost (#3388)
  let ip = peerIp(request) ?? '';
  if (!ip) { try { ip = server?.requestIP?.(request)?.address ?? ''; } catch { /* none */ } }
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

const HERE = `http://127.0.0.1:${PORT}/api/v1/auth`; // with v1: /api/x answers with a redirect, which curl does not follow by itself
const WHY = 'one passkey signs in to every space, so a login or a sign-in is not enough';
const ADD = `Adding a passkey takes the 8-digit setup code or the master token: ${WHY}. The machine arra runs on shows the code: curl -s ${HERE}/passkey/setup-code. Type it into Setup code under Settings > Passkeys.`;
const REMOVE = `Removing a passkey takes the master token: ${WHY}. On the machine arra runs on: curl -X DELETE -H "Authorization: Bearer $ORACLE_MCP_HTTP_TOKEN" ${HERE}/passkeys/<id>. The ids: ${HERE}/passkeys.`;

/**
 * Who may add or remove a passkey: null, or the answer. Passkeys are one file for the whole store, and signing in with one gives a session in whichever
 * space a request names. So a login, a session and the credential of a space are not enough, whatever is locked: adding takes a live setup code, which only
 * a request at this machine gets, or the master token, and removing takes the master token. While the sign-in of the named space is off, the person at this
 * machine adds without a code, and removes where the server holds no credential at all. Asked before each of the two steps of adding.
 */
export function passkeyRefusal(act: 'add' | 'remove', server: any, request: Request, setupCode?: string): PasskeyError | null {
  if (act === 'add' && setupCode && checkSetupCode(setupCode, false)) return null;
  if (holdsMasterToken(request.headers)) return null;
  const denied = storeAdminDenied(request);
  const atThisMachine = act === 'add' ? isDirectLocal(server, request) : !denied && noCredentialsConfigured();
  if (atThisMachine && getScopedSetting('auth_enabled') !== 'true') return null;
  const shared = sharedMasterValue(request.headers);
  if (shared) return new PasskeyError(403, shared);
  if (act === 'add') return new PasskeyError(401, ADD);
  const none = configuredMcpHttpToken() || process.env.ARRA_API_KEY?.trim() ? '' : ' None is set on this server: set ORACLE_MCP_HTTP_TOKEN, or remove it at that machine with the sign-in switched off.';
  return new PasskeyError(denied?.status ?? 403, REMOVE + none);
}

export function fail(set: any, error: unknown) {
  if (error instanceof PasskeyError) { set.status = error.status; return { success: false, error: error.message }; }
  throw error;
}

export const view = (k: ReturnType<typeof listPasskeys>[number]) => ({
  id: k.id, label: k.label, rpId: k.rpId, deviceType: k.deviceType, backedUp: k.backedUp,
  transports: k.transports, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt,
});

/** What the settings route adds to its answer when it switches a sign-in on: the passkeys there are, for each of them opens this lock too. */
export function passkeysThatOpen() {
  const passkeys = listPasskeys().map(view);
  return passkeys.length ? { passkeys, passkeysNote: 'Each of these passkeys signs in here too. Remove the ones you do not know: that takes the master token.' } : { passkeys };
}
