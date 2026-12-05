import { t } from 'elysia';
import { registrationOptions } from '../../auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail, mayEnrol } from './passkey-model.ts';

export default route('POST /api/auth/passkey/register/options', (app, path) => app.post(path, async ({ body, server, request, cookie, set }) => {
  if (!mayEnrol(server, request, cookie, body?.setupCode)) {
    set.status = 401;
    return { success: false, error: 'sign in, or give a setup code from this machine (GET /api/auth/passkey/setup-code on 127.0.0.1)' };
  }
  try { return { success: true, options: await registrationOptions(request) }; } catch (e) { return fail(set, e); }
}, { body: t.Optional(t.Object({ setupCode: t.Optional(t.String()) })), detail: detail('Start enrolling a passkey') }));
