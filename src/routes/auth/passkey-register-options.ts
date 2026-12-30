import { t } from 'elysia';
import { registrationOptions } from '@/auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail, passkeyRefusal } from './passkey-model.ts';

export default route('POST /api/auth/passkey/register/options', (app, path) => app.post(path, async ({ body, server, request, set }) => {
  const refused = passkeyRefusal('add', server, request, body?.setupCode);
  if (refused) return fail(set, refused);
  try { return { success: true, options: await registrationOptions(request) }; } catch (e) { return fail(set, e); }
}, { body: t.Optional(t.Object({ setupCode: t.Optional(t.String()) })), detail: detail('Start enrolling a passkey (a setup code or the master token)') }));
