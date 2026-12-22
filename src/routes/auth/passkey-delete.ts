import { removePasskey } from '@/auth/passkey-store.ts';
import { storeAdminDenied } from '@/server/store-admin.ts';
import { route } from '../route.ts';
import { detail } from './passkey-model.ts';

export default route('DELETE /api/auth/passkeys/:id', (app, path) => app.delete(path, ({ params, request, set }) => {
  const denied = storeAdminDenied(request);
  if (denied) { set.status = denied.status; return { success: false, error: denied.error }; }
  return removePasskey(params.id) ? { success: true } : (set.status = 404, { success: false, error: 'no such passkey' });
}, { detail: detail('Remove a passkey (store admin)') }));
