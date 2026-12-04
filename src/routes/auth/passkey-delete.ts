import { removePasskey } from '../../auth/passkey-store.ts';
import { route } from '../route.ts';
import { detail, hasSession } from './passkey-model.ts';

export default route('DELETE /api/auth/passkeys/:id', (app, path) => app.delete(path, ({ params, cookie, set }) => {
  if (!hasSession(cookie)) { set.status = 401; return { success: false, error: 'sign in first' }; }
  return removePasskey(params.id) ? { success: true } : (set.status = 404, { success: false, error: 'no such passkey' });
}, { detail: detail('Remove a passkey') }));
