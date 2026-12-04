import { isDbLockError } from '../../db/index.ts';
import { getScopedSetting } from '../../db/scoped-settings.ts';
import { activeTenantId } from '../../middleware/tenant.ts';
import {
  SESSION_COOKIE_NAME,
  isAuthenticated,
  isLocalNetwork,
} from './session.ts';
import { route } from '../route.ts';

export default route('GET /api/auth/status', (app, path) => app.get(path, ({ server, request, cookie }) => {
  const sessionValue = cookie[SESSION_COOKIE_NAME]?.value as string | undefined;
  try {
    const authEnabled = getScopedSetting('auth_enabled') === 'true';
    const hasPassword = !!getScopedSetting('auth_password_hash');
    const localBypass = getScopedSetting('auth_local_bypass') !== 'false';
    const isLocal = isLocalNetwork(server, request);
    const authenticated = isAuthenticated(server, request, sessionValue);
    const tenantId = activeTenantId();

    return { authenticated, authEnabled, hasPassword, localBypass, isLocal, tenantId };
  } catch (err) {
    if (isDbLockError(err)) {
      return {
        authenticated: false,
        authEnabled: false,
        hasPassword: false,
        localBypass: true,
        isLocal: true,
        tenantId: activeTenantId(),
        indexing: true,
      };
    }
    throw err;
  }
}, {
  detail: {
    tags: ['auth'],
    menu: { group: 'hidden' },
    summary: 'Current auth + session state',
  },
}));
