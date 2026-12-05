import { loginOptions } from '../../auth/passkey.ts';
import { route } from '../route.ts';
import { detail, fail } from './passkey-model.ts';

export default route('POST /api/auth/passkey/login/options', (app, path) => app.post(path, async ({ request, set }) => {
  try { return { success: true, options: await loginOptions(request) }; } catch (e) { return fail(set, e); }
}, { detail: detail('Start a passkey sign-in') }));
