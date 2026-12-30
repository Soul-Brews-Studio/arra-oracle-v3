import { getScopedSetting, setScopedSetting } from '@/db/scoped-settings.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { LOCALE_SETTING } from '@/plugins/sdk/i18n.ts';
import { I18N_LOCALE } from '@/plugins/sdk/i18n-manifest.ts';
import { holdsMasterToken } from '@/middleware/all-spaces.ts';
import { passkeysThatOpen } from '../auth/passkey-model.ts';
import { passwordMatches, usablePassword } from '../auth/session.ts';
import { UpdateSettingsBody } from './model.ts';
import { route } from '../route.ts';

export default route('POST /api/settings/', (app, path) => app.post(path, async ({ body, set, request }) => {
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
    if (existingHash && !holdsMasterToken(request.headers)) { // the owner's token stands in for a password that is lost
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
    if (existingHash && !holdsMasterToken(request.headers)) { // the owner's token stands in for a password that is lost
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

  if (body.locale !== undefined) {
    const locale = body.locale === null ? '' : body.locale.trim().toLowerCase();
    if (locale && !I18N_LOCALE.test(locale)) {
      set.status = 400;
      return { error: 'locale must be 2 or 3 letters, like en or th' };
    }
    setScopedSetting(LOCALE_SETTING, locale || null);
  }

  return {
    success: true,
    locale: getScopedSetting(LOCALE_SETTING),
    authEnabled: getScopedSetting('auth_enabled') === 'true',
    localBypass: getScopedSetting('auth_local_bypass') !== 'false',
    hasPassword: !!getScopedSetting('auth_password_hash'),
    tenantId: activeTenantId(),
    ...(body.authEnabled === true ? passkeysThatOpen() : {}),
  };
}, {
  body: UpdateSettingsBody,
  detail: {
    tags: ['settings'],
    menu: { group: 'hidden' },
    summary: 'Update oracle settings',
  },
}));
