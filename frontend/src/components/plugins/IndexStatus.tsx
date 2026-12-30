import { useState, type FormEvent } from 'react';
import { useT } from '@ui-oracle/shared-ui';
import { useIsAdmin } from '../../hooks/useIsAdmin';
import { addIndex, removeIndex, restoreDefaultIndex } from '../../plugins/indexes';
import type { AvailableIndex } from '../../plugins/available';

/**
 * Above the Available list: one line per plugin index (name, status, how many it listed), a Remove button on each one
 * that is configured in plugin-indexes.json, and a small form to add one. An index set by ORACLE_PLUGIN_INDEX has no
 * buttons: that variable wins over the file. A private index names the environment variable that holds its token; the
 * token itself is never typed here.
 */
const FIELD = 'rounded border border-border bg-bg-elevated px-2 py-1 text-xs text-text-primary focus-visible:outline-2 focus-visible:outline-accent';
const BUTTON = 'rounded border border-border px-2 py-0.5 text-xs text-text-secondary hover:text-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50';

export function IndexStatus({ indexes, onChanged, onNote, onError, admin: given }: {
  admin?: boolean;
  indexes: AvailableIndex[];
  onChanged: () => Promise<void>;
  onNote: (note: string | null) => void;
  onError: (error: string | null) => void;
}) {
  const t = useT();
  const asked = useIsAdmin();
  const admin = given ?? asked; // the indexes are store-wide: only an admin edits them (#3388)
  const status: Record<AvailableIndex['from'], string> = { network: t('plugins.index.fetched'), cache: t('plugins.index.cached'), stale: t('plugins.index.stale'), none: t('plugins.index.none') };
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', url: '', tokenEnv: '' });
  const fromEnv = indexes.some((index) => index.source === 'env');
  const hasDefault = indexes.some((index) => index.source === 'default');

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true);
    onError(null);
    onNote(null);
    try {
      await action();
      onNote(done);
      await onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => { await addIndex(form); setForm({ name: '', url: '', tokenEnv: '' }); }, t('plugins.index.added', { name: form.name.trim() }));
  }

  return (
    <div className="mb-4">
      <ul aria-label={t('plugins.index.label')} className="mb-2 space-y-1">
        {indexes.map((index) => (
          <li key={index.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
            <span className="font-mono text-text-primary" title={index.fetchedAt ? t('plugins.index.urlFetched', { url: index.url, when: index.fetchedAt }) : index.url}>{index.name}</span>
            <span>{status[index.from]}</span>
            <span>{t('plugins.index.listed', { count: index.count })}</span>
            {index.private && <span className="rounded border border-border px-1.5 py-0.5 text-[11px] text-text-muted">{t('plugins.index.private')}</span>}
            {!admin ? null : index.source === 'env'
              ? <span className="text-text-muted">{t('plugins.index.fromEnv')}</span>
              : <button type="button" disabled={busy} className={BUTTON} onClick={() => void run(() => removeIndex(index.name), t('plugins.index.removed', { name: index.name }))}>{t('common.remove')}</button>}
          </li>
        ))}
      </ul>
      {admin && !fromEnv && (
        <details className="text-xs text-text-secondary">
          <summary className="cursor-pointer hover:text-text-primary">{t('plugins.index.add')}</summary>
          <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1">{t('plugins.index.name')}
              <input className={FIELD} required pattern="[a-z0-9][a-z0-9-]*" maxLength={64} placeholder="fleet" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">URL
              <input className={`${FIELD} w-72`} required type="url" placeholder="https://…/index.json" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1">{t('plugins.index.token')}
              <input className={FIELD} pattern="ARRA_PLUGIN_INDEX_TOKEN_[A-Z0-9_]+" placeholder="ARRA_PLUGIN_INDEX_TOKEN_FLEET" value={form.tokenEnv} onChange={(e) => setForm({ ...form, tokenEnv: e.target.value })} />
            </label>
            <button type="submit" disabled={busy} className={BUTTON}>{t('common.add')}</button>
            {!hasDefault && <button type="button" disabled={busy} className={BUTTON} onClick={() => void run(restoreDefaultIndex, t('plugins.index.restored'))}>{t('plugins.index.restore')}</button>}
          </form>
        </details>
      )}
    </div>
  );
}
