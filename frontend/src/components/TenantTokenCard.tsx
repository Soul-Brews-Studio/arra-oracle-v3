import { useState } from 'react';
import { UI, activeOrigin, canSendToken, forgetAnswers, getTenantToken, setTenantToken, useT } from '@ui-oracle/shared-ui';

/** Save a pasted token (trimmed); an empty one, and one that no request could carry, saves nothing. True when a token was saved. */
export function saveTenantToken(value: string): boolean {
  const token = value.trim();
  if (!token || !canSendToken(token)) return false;
  setTenantToken(token);
  return true;
}

/** The notes it opened go with it: the lists and notes this browser keeps to draw pages faster. */
export async function clearTenantToken(): Promise<void> {
  setTenantToken('');
  await forgetAnswers();
}

/**
 * Settings, Space token (#3328): the X-Oracle-Tenant-Token a server with ORACLE_TENANT_TOKENS asks for. shared-ui sends it
 * on every /api request once set (space.ts), but until now it could only be set from the browser console. The card shows
 * whether one is set, never its value; the field is a password field that is never filled in. There is one token for
 * every space of a server, and it belongs to that server (space.ts).
 */
export function TenantTokenCard({ onChange }: { onChange?: () => void }) {
  const t = useT();
  const [isSet, setIsSet] = useState(() => getTenantToken() !== '');
  const [value, setValue] = useState('');
  const [unfit, setUnfit] = useState(false);
  function save() {
    const saved = saveTenantToken(value);
    setUnfit(!saved && value.trim() !== '');
    setIsSet(getTenantToken() !== '');
    setValue('');
    if (saved) onChange?.();
  }
  async function clear() {
    await clearTenantToken();
    setUnfit(false);
    setIsSet(getTenantToken() !== '');
    onChange?.();
  }
  return (
    <div className={`${UI.card} mb-6`}>
      <h2 className="text-lg font-semibold text-text-primary mb-2">{t('settings.tenantToken.title')}</h2>
      <p className="text-text-secondary text-sm mb-3 break-words">{t('settings.tenantToken.hint', { host: activeOrigin })}</p>
      <p className="text-sm text-text-primary mb-3" data-tenant-token={isSet ? 'set' : 'none'}>
        {t(isSet ? 'settings.tenantToken.set' : 'settings.tenantToken.none')}
      </p>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label className="flex flex-1 min-w-48 flex-col gap-1 text-[13px] text-text-secondary">
          {t('settings.tenantToken.label')}
          <input type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)}
            placeholder={t('settings.tenantToken.placeholder')} className={UI.input} />
        </label>
        <button type="submit" className={UI.btnPrimary} disabled={!value.trim()}>{t('settings.tenantToken.save')}</button>
        {isSet && <button type="button" onClick={clear} className={UI.btnDanger}>{t('settings.tenantToken.clear')}</button>}
      </form>
      {unfit && <p role="alert" className="mt-3 text-sm text-warning">{t('settings.tenantToken.unfit')}</p>}
    </div>
  );
}
