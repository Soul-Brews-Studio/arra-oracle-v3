import { removePasskey } from '@/auth/passkey-store.ts';
import { route } from '../route.ts';
import { detail, fail, passkeyRefusal } from './passkey-model.ts';

export default route('DELETE /api/auth/passkeys/:id', (app, path) => app.delete(path, ({ params, server, request, set }) => {
  const refused = passkeyRefusal('remove', server, request);
  if (refused) return fail(set, refused);
  return removePasskey(params.id) ? { success: true } : (set.status = 404, { success: false, error: 'no such passkey' });
}, { detail: detail('Remove a passkey (the master token)') }));
