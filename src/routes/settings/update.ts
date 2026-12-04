import { getScopedSetting, setScopedSetting } from '../../db/scoped-settings.ts';
import { activeTenantId } from '../../middleware/tenant.ts';
import { passwordMatches, usablePassword } from '../auth/session.ts';
import { UpdateSettingsBody } from './model.ts';
import { route } from '../route.ts';

export default route('POST /api/settings/', (app, path) => app.post(path, async ({ body, set }) => {
  const nextPassword = usablePassword(body.newPassword);
  const currentPassword = usablePassword(body.currentPassword);

  if (body.newPassword !== undefined && !nextPassword) {
    set.status = 400;
    return { error: 'Password required' };
  }

  if (nextPassword && body.removePassword === true) {
    set.status = 400;
    return { error: 'Cannot set and remove password in the same request' };
  }

  if (nextPassword) {
    const existingHash = getScopedSetting('auth_password_hash');
    if (existingHash) {
      if (!currentPassword) {
        set.status = 400;
        return { error: 'Current password required' };
      }
      const valid = await passwordMatches(currentPassword, existingHash);
      if (!valid) {
        set.status = 401;
        return { error: 'Current password is incorrect' };
      }
    }
    const hash = await Bun.password.hash(nextPassword);
    setScopedSetting('auth_password_hash', hash);
  }

  if (body.removePassword === true) {
    const existingHash = getScopedSetting('auth_password_hash');
    if (existingHash) {
      if (!currentPassword) {
        set.status = 400;
        return { error: 'Current password required' };
      }
      const valid = await passwordMatches(currentPassword, existingHash);
      if (!valid) {
        set.status = 401;
        return { error: 'Current password is incorrect' };
      }
    }
    setScopedSetting('auth_password_hash', null);
    setScopedSetting('auth_enabled', 'false');
  }

  if (typeof body.authEnabled === 'boolean') {
    if (body.authEnabled && !getScopedSetting('auth_password_hash')) {
      set.status = 400;
      return { error: 'Cannot enable auth without password' };
    }
    setScopedSetting('auth_enabled', body.authEnabled ? 'true' : 'false');
  }

  if (typeof body.localBypass === 'boolean') {
    setScopedSetting('auth_local_bypass', body.localBypass ? 'true' : 'false');
  }

  return {
    success: true,
    authEnabled: getScopedSetting('auth_enabled') === 'true',
    localBypass: getScopedSetting('auth_local_bypass') !== 'false',
    hasPassword: !!getScopedSetting('auth_password_hash'),
    tenantId: activeTenantId(),
  };
}, {
  body: UpdateSettingsBody,
  detail: {
    tags: ['settings'],
    menu: { group: 'hidden' },
    summary: 'Update oracle settings',
  },
}));
