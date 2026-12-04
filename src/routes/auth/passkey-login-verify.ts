import { t } from 'elysia';
import { relyingParty, verifyLogin } from '../../auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail } from './passkey-model.ts';
import { SESSION_COOKIE_NAME, SESSION_DURATION_MS, generateSessionToken } from './session.ts';

export default route('POST /api/auth/passkey/login/verify', (app, path) => app.post(path, async ({ body, request, cookie, set }) => {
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
}, { body: t.Object({ response: t.Any() }), detail: detail('Finish a passkey sign-in (sets oracle_session)') }));
