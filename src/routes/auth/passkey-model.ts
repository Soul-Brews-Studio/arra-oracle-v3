/**
 * Shared by the passkey routes (passkey-*.ts): sign in to this arra with a passkey (fingerprint, face,
 * security key).
 *
 *   GET    /api/auth/passkeys                    the enrolled passkeys (no secrets: public keys only)
 *   GET    /api/auth/passkey/setup-code          a one-time 8-digit code; ONLY a direct localhost request
 *                                                (not one forwarded by tailscale serve) gets one
 *   POST   /api/auth/passkey/register/options    { setupCode? }      a session or a live code is required
 *   POST   /api/auth/passkey/register/verify     { response, label?, setupCode? }
 *   POST   /api/auth/passkey/login/options       anyone may ask; only an enrolled passkey can answer
 *   POST   /api/auth/passkey/login/verify        { response } -> sets the same oracle_session cookie as /login
 *   DELETE /api/auth/passkeys/:id                a signed-in session only
 */
import { checkSetupCode, listPasskeys } from '../../auth/passkey-store.ts';
import { PasskeyError } from '../../auth/passkey.ts';
import { peerIp } from '../../arra/net.ts';
import { getScopedSetting } from '../../db/scoped-settings.ts';
import { SESSION_COOKIE_NAME, verifySessionToken } from './session.ts';

export const detail = (summary: string) => ({ tags: ['auth'], menu: { group: 'hidden' as const }, summary });

/** A request from this machine that no proxy forwarded: the owner at the keyboard. */
export function isDirectLocal(server: any, request: Request): boolean {
  if (request.headers.get('x-forwarded-for') || request.headers.get('tailscale-user-login')) return false;
  let ip = peerIp(request) ?? '';
  if (!ip) { try { ip = server?.requestIP?.(request)?.address ?? ''; } catch { /* none */ } }
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

export function hasSession(cookie: any): boolean {
  return verifySessionToken((cookie[SESSION_COOKIE_NAME]?.value as string | undefined) ?? '');
}

/** Enrolling needs proof of ownership: a session, a live setup code, or (auth off) the owner's own machine. */
export function mayEnrol(server: any, request: Request, cookie: any, setupCode?: string): boolean {
  if (hasSession(cookie)) return true;
  if (setupCode && checkSetupCode(setupCode, false)) return true;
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
