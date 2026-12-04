import { createSetupCode } from '../../auth/passkey-store.ts';
import { route } from '../route.ts';
import { detail, isDirectLocal } from './passkey-model.ts';

export default route('GET /api/auth/passkey/setup-code', (app, path) => app.get(path, ({ server, request, set }) => {
  if (!isDirectLocal(server, request)) {
    set.status = 403;
    return { success: false, error: 'setup codes are given only on this machine: curl http://127.0.0.1:<port>/api/auth/passkey/setup-code' };
  }
  return { success: true, ...createSetupCode() };
}, { detail: detail('One-time code to enrol the first passkey (direct localhost only)') }));
