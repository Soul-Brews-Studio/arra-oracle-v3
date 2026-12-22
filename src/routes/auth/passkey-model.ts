/**
 * Shared by the passkey routes (passkey-*.ts): sign in to this arra with a passkey (fingerprint, face,
 * security key).
 *
 *   GET    /api/auth/passkeys                    the enrolled passkeys (no secrets: public keys only)
 *   GET    /api/auth/passkey/setup-code          a one-time 8-digit code; ONLY a direct localhost request
 *                                                (not one forwarded by tailscale serve) gets one
 *   POST   /api/auth/passkey/register/options    { setupCode? }      a live code or a store admin is required
 *   POST   /api/auth/passkey/register/verify     { response, label?, setupCode? }
 *   POST   /api/auth/passkey/login/options       anyone may ask; only an enrolled passkey can answer
 *   POST   /api/auth/passkey/login/verify        { response } -> sets the same oracle_session cookie as /login
 *   DELETE /api/auth/passkeys/:id                a store admin only (passkeys are store-wide, #3388)
 */
import { checkSetupCode, listPasskeys } from '@/auth/passkey-store.ts';
import { PasskeyError } from '@/auth/passkey.ts';
import { isLoopbackBase } from '@/arra/loopback-base.ts';
import { crossOriginRefusal } from '@/connect/cross-site.ts';
import { peerIp } from '@/arra/net.ts';
import { getScopedSetting } from '@/db/scoped-settings.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';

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

/**
 * Passkeys are one file for the whole store, and signing in with one gives a session in whichever space the request names. So managing them
 * is a store-admin act (#3388): a session is per space (a named space may set its own password) and no longer proves it. Enrolling takes a
 * live setup code (given only on this machine), a store admin (src/server/store-admin.ts), or (auth off) the owner's own machine.
 */
export function mayEnrol(server: any, request: Request, _cookie: any, setupCode?: string): boolean {
  if (setupCode && checkSetupCode(setupCode, false)) return true;
  if (storeAdminDenied(request) === null) return true;
  return getScopedSetting('auth_enabled') !== 'true' && isDirectLocal(server, request);
}

export function fail(set: any, error: unknown) {
  if (error instanceof PasskeyError) { set.status = error.status; return { success: false, error: error.message }; }
  throw error;
}

export const view = (k: ReturnType<typeof listPasskeys>[number]) => ({
  id: k.id, label: k.label, rpId: k.rpId, deviceType: k.deviceType, backedUp: k.backedUp,
  transports: k.transports, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt,
});
