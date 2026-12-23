/** Who may write what is the owner's: a store admin (store-admin.ts), and one who has nothing but a login sends it from Studio's own page. */
import { ownPageRefusal } from '@/connect/cross-site.ts';
import { isAdminRequest } from '@/connect/identity.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { storeAdminDenied, type StoreAdminDenial } from './store-admin.ts';

type Env = Record<string, string | undefined>;

export function ownerWriteDenied(request: Request, env: Env = process.env): StoreAdminDenial | null {
  const denied = storeAdminDenied(request, env, 'POST');
  if (denied || holdsMasterToken(request.headers, env) || !isAdminRequest(request, env)) return denied;
  const refused = ownPageRefusal(request);
  return refused ? { status: 403, error: refused } : null;
}
