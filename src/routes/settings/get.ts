import { getScopedSetting } from '@/db/scoped-settings.ts';
import { LOCALE_SETTING } from '@/plugins/sdk/i18n.ts';
import { currentVaultReport } from '@/vault/report.ts';
import { activeTenantId } from '@/middleware/tenant.ts';
import { route } from '../route.ts';

export default route('GET /api/settings/', (app, path) => app.get(path, () => {
  const authEnabled = getScopedSetting('auth_enabled') === 'true';
  const localBypass = getScopedSetting('auth_local_bypass') !== 'false';
  const hasPassword = !!getScopedSetting('auth_password_hash');
  const vaultRepo = getScopedSetting('vault_repo');
  const { state: vaultState, path: vaultPath, error: vaultError } = currentVaultReport();
  return { authEnabled, localBypass, hasPassword, locale: getScopedSetting(LOCALE_SETTING), vaultRepo, vaultPath, vaultState, ...(vaultError ? { vaultError } : {}), tenantId: activeTenantId() };
}, {
  detail: {
    tags: ['settings'],
    menu: { group: 'hidden' },
    summary: 'Read oracle settings',
  },
}));
