import { UI, formatN, useT } from '@ui-oracle/shared-ui';

export interface SpaceChoice { id: string; name: string }

export interface ActionBarProps {
  count: number;
  files: number;
  spaces: readonly SpaceChoice[];
  space: string;
  busy: boolean;
  message: string | null;
  onSpace: (id: string) => void;
  onIngest: () => void;
}

/** Sticky at the bottom of the page: what is picked, where it goes, and the one action. */
export function ActionBar({ count, files, spaces, space, busy, message, onSpace, onIngest }: ActionBarProps) {
  const t = useT();
  return (
    <div data-vault-actions className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center gap-4 border-t border-border bg-bg-card/95 px-4 py-3 backdrop-blur">
      <div className="min-w-0 flex-1 text-[14px] text-text-secondary">
        <span data-picked-text>{t('vaults.bar.picked', { n: formatN(count), files: formatN(files) })}</span>
        {message && <span data-ingest-message className="ml-3 text-text-muted">{message}</span>}
      </div>
      <label className="flex items-center gap-2 text-[13px] text-text-muted">
        {t('vaults.bar.into')}
        <select className="select select-sm border-border bg-bg-card text-text-primary" value={space} onChange={(e) => onSpace(e.target.value)} aria-label={t('vaults.bar.into')}>
          <option value="default">{t('vaults.bar.default')}</option>
          {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button type="button" className={UI.btnPrimary} disabled={busy || count === 0} onClick={onIngest}>
        {busy ? t('vaults.bar.running') : t('vaults.bar.ingest')}
      </button>
    </div>
  );
}
