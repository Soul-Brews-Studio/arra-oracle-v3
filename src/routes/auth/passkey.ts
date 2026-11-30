/**
 * /api/auth/passkey/* — sign in to this arra with a passkey (fingerprint, face, security key).
 *
 *   GET    /passkeys                    the enrolled passkeys (no secrets: public keys only)
 *   GET    /passkey/setup-code          a one-time 8-digit code; ONLY a direct localhost request
 *                                       (not one forwarded by tailscale serve) gets one
 *   POST   /passkey/register/options    { setupCode? }      a session or a live code is required
 *   POST   /passkey/register/verify     { response, label?, setupCode? }
 *   POST   /passkey/login/options       anyone may ask; only an enrolled passkey can answer
 *   POST   /passkey/login/verify        { response } -> sets the same oracle_session cookie as /login
 *   DELETE /passkeys/:id                a signed-in session only
 */
import { Elysia, t } from 'elysia';
import { checkSetupCode, createSetupCode, listPasskeys, removePasskey } from '../../auth/passkey-store.ts';
import { loginOptions, PasskeyError, registrationOptions, relyingParty, verifyLogin, verifyRegistration } from '../../auth/passkey.ts';
import { peerIp } from '../../arra/net.ts';
import { getScopedSetting } from '../../db/scoped-settings.ts';
import { SESSION_COOKIE_NAME, SESSION_DURATION_MS, generateSessionToken, verifySessionToken } from './index.ts';

const detail = (summary: string) => ({ tags: ['auth'], menu: { group: 'hidden' as const }, summary });

/** A request from this machine that no proxy forwarded: the owner at the keyboard. */
export function isDirectLocal(server: any, request: Request): boolean {
  if (request.headers.get('x-forwarded-for') || request.headers.get('tailscale-user-login')) return false;
  let ip = peerIp(request) ?? '';
  if (!ip) { try { ip = server?.requestIP?.(request)?.address ?? ''; } catch { /* none */ } }
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function hasSession(cookie: any): boolean {
  return verifySessionToken((cookie[SESSION_COOKIE_NAME]?.value as string | undefined) ?? '');
}

/** Enrolling needs proof of ownership: a session, a live setup code, or (auth off) the owner's own machine. */
function mayEnrol(server: any, request: Request, cookie: any, setupCode?: string): boolean {
  if (hasSession(cookie)) return true;
  if (setupCode && checkSetupCode(setupCode, false)) return true;
  return getScopedSetting('auth_enabled') !== 'true' && isDirectLocal(server, request);
}

function fail(set: any, error: unknown) {
  if (error instanceof PasskeyError) { set.status = error.status; return { success: false, error: error.message }; }
  throw error;
}

const view = (k: ReturnType<typeof listPasskeys>[number]) => ({
  id: k.id, label: k.label, rpId: k.rpId, deviceType: k.deviceType, backedUp: k.backedUp,
  transports: k.transports, createdAt: k.createdAt, lastUsedAt: k.lastUsedAt,
});

export const passkeyRoutes = new Elysia()
  .get('/passkeys', ({ request }) => {
    let rpId: string | null = null;
    try { rpId = relyingParty(request).rpId; } catch { /* plain http: still list */ }
    return { success: true, rpId, passkeys: listPasskeys().map(view) };
  }, { detail: detail('Enrolled passkeys (public keys only)') })
  .get('/passkey/setup-code', ({ server, request, set }) => {
    if (!isDirectLocal(server, request)) {
      set.status = 403;
      return { success: false, error: 'setup codes are given only on this machine: curl http://127.0.0.1:<port>/api/auth/passkey/setup-code' };
    }
    return { success: true, ...createSetupCode() };
  }, { detail: detail('One-time code to enrol the first passkey (direct localhost only)') })
  .post('/passkey/register/options', async ({ body, server, request, cookie, set }) => {
    if (!mayEnrol(server, request, cookie, body?.setupCode)) {
      set.status = 401;
      return { success: false, error: 'sign in, or give a setup code from this machine (GET /api/auth/passkey/setup-code on 127.0.0.1)' };
    }
    try { return { success: true, options: await registrationOptions(request) }; } catch (e) { return fail(set, e); }
  }, { body: t.Optional(t.Object({ setupCode: t.Optional(t.String()) })), detail: detail('Start enrolling a passkey') })
  .post('/passkey/register/verify', async ({ body, server, request, cookie, set }) => {
    if (!mayEnrol(server, request, cookie, body.setupCode)) {
      set.status = 401;
      return { success: false, error: 'not allowed to enrol a passkey' };
    }
    try {
      const key = await verifyRegistration(request, body.response, body.label ?? '');
      if (body.setupCode) checkSetupCode(body.setupCode, true);
      return { success: true, passkey: view(key) };
    } catch (e) { return fail(set, e); }
  }, {
    body: t.Object({ response: t.Any(), label: t.Optional(t.String()), setupCode: t.Optional(t.String()) }),
    detail: detail('Finish enrolling a passkey'),
  })
  .post('/passkey/login/options', async ({ request, set }) => {
    try { return { success: true, options: await loginOptions(request) }; } catch (e) { return fail(set, e); }
  }, { detail: detail('Start a passkey sign-in') })
  .post('/passkey/login/verify', async ({ body, request, cookie, set }) => {
    try {
      const key = await verifyLogin(request, body.response);
      cookie[SESSION_COOKIE_NAME].set({
        value: generateSessionToken(),
        httpOnly: true,
        secure: relyingParty(request).origin.startsWith('https:'),
        sameSite: 'lax',
        maxAge: SESSION_DURATION_MS / 1000,
        path: '/',
      });
      return { success: true, passkey: { id: key.id, label: key.label } };
    } catch (e) { return fail(set, e); }
  }, { body: t.Object({ response: t.Any() }), detail: detail('Finish a passkey sign-in (sets oracle_session)') })
  .delete('/passkeys/:id', ({ params, cookie, set }) => {
    if (!hasSession(cookie)) { set.status = 401; return { success: false, error: 'sign in first' }; }
    return removePasskey(params.id) ? { success: true } : (set.status = 404, { success: false, error: 'no such passkey' });
  }, { detail: detail('Remove a passkey') });
