import { t } from 'elysia';
import { checkSetupCode } from '@/auth/passkey-store.ts';
import { dropChallenge, verifyRegistration } from '@/auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail, passkeyRefusal, view } from './passkey-model.ts';

export default route('POST /api/auth/passkey/register/verify', (app, path) => app.post(path, async ({ body, server, request, set }) => {
  // Asked again: the options may have been given to somebody else, or before the sign-in was switched on. What is refused here is used up.
  const refused = passkeyRefusal('add', server, request, body.setupCode);
  if (refused) { dropChallenge(body.response); return fail(set, refused); }
  try {
    const key = await verifyRegistration(request, body.response, body.label ?? '');
    if (body.setupCode) checkSetupCode(body.setupCode, true);
    return { success: true, passkey: view(key) };
  } catch (e) { return fail(set, e); }
}, {
  body: t.Object({ response: t.Any(), label: t.Optional(t.String()), setupCode: t.Optional(t.String()) }),
  detail: detail('Finish enrolling a passkey'),
}));
