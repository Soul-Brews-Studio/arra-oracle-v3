import { listPasskeys } from '../../auth/passkey-store.ts';
import { relyingParty } from '../../auth/passkey.ts';
import { route } from '../route.ts';
import { detail, view } from './passkey-model.ts';

export default route('GET /api/auth/passkeys', (app, path) => app.get(path, ({ request }) => {
  let rpId: string | null = null;
  try { rpId = relyingParty(request).rpId; } catch { /* plain http: still list */ }
  return { success: true, rpId, passkeys: listPasskeys().map(view) };
}, { detail: detail('Enrolled passkeys (public keys only)') }));
