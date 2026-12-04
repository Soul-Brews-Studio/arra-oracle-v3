import { t } from 'elysia';
import { checkSetupCode } from '../../auth/passkey-store.ts';
import { verifyRegistration } from '../../auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail, mayEnrol, view } from './passkey-model.ts';

export default route('POST /api/auth/passkey/register/verify', (app, path) => app.post(path, async ({ body, server, request, cookie, set }) => {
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
}));
