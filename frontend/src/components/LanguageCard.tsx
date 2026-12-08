import { useState } from 'react';
import { UI, useLocale, useT } from '@ui-oracle/shared-ui';
import { chooseLocale, savedLocale, supportedLocales } from '../i18n/boot';

/** Language names are shown in their own language, so a user who cannot read the current one can still find theirs. */
const NAME: Record<string, string> = { en: 'English', th: 'ไทย' };

/**
 * Settings, Language (#3161): `Automatic` follows the browser; a language is applied at once (every `useT()` re-renders)
 * and saved with the Studio's settings, so another browser of the same arra opens in it too.
 */
export function LanguageCard() {
  const t = useT();
  const active = useLocale();
  const [saved, setSaved] = useState(savedLocale());
  const [error, setError] = useState<string | null>(null);
  async function pick(value: string) {
    setSaved(value || null);
    setError(await chooseLocale(value || null));
  }
  return (
    <div className="bg-bg-card border border-border rounded-xl p-4 md:p-6 mb-6">
      <h2 className="text-lg font-semibold text-text-primary mb-2">{t('settings.language.title')}</h2>
      <div className="flex flex-wrap items-center justify-between gap-4 py-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="ui-language" className="text-[15px] font-medium text-text-primary">{t('settings.language.label')}</label>
          <span className="text-[13px] text-text-secondary">{t('settings.language.hint')}</span>
        </div>
        <select id="ui-language" value={saved ?? ''} onChange={(e) => void pick(e.target.value)} className={`${UI.select} min-w-40 cursor-pointer`}>
          <option value="">{t('settings.language.auto', { language: NAME[active] ?? active })}</option>
          {supportedLocales().map((code) => <option key={code} value={code}>{NAME[code] ?? code}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-400">{t('settings.language.notSaved', { error })}</p>}
    </div>
  );
}
