import { useState } from 'react';
import { UI, useT } from '@ui-oracle/shared-ui';
import { announceTiersChanged, type TiersClient } from '../../api/tiers';
import { moveLines } from './editorModel';
import { runResort, type ResortState } from './resortModel';

/**
 * After a save that switched a tier or changed its auto-fill: "Re-sort existing notes?". Preview asks POST /api/tiers/resolve
 * with dry_run and lists the moves ("learning → inbox 120"); Apply runs it for real. Nothing moves until Apply.
 */
export function ResortBar({ client, labels, onClose }: { client: Pick<TiersClient, 'resolve'>; labels: Record<string, string>; onClose: () => void }) {
  const t = useT();
  const [state, setState] = useState<ResortState>({ step: 'ask' });

  async function run(dryRun: boolean) {
    setState({ step: 'working' });
    const next = await runResort(client, dryRun);
    setState(next);
    if (next.step === 'done') announceTiersChanged();
  }

  const busy = state.step === 'working';
  const lines = state.step === 'preview' ? moveLines(state.moves, labels) : [];
  return (
    <section aria-label={t('tiers.resort.title')} className="mb-6 rounded-xl border border-accent/40 bg-accent/[0.05] px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text-primary">{t('tiers.resort.title')}</h2>
          <p className="mt-1 text-sm text-text-secondary">{t('tiers.resort.hint')}</p>
        </div>
        <div className="flex items-center gap-2">
          {state.step !== 'done' && <button type="button" disabled={busy} className={`${UI.btn} cursor-pointer`} onClick={() => void run(true)}>{busy ? t('tiers.resort.working') : t('tiers.resort.preview')}</button>}
          {state.step !== 'done' && <button type="button" disabled={busy} className={`${UI.btnPrimary} cursor-pointer`} onClick={() => void run(false)}>{t('tiers.resort.apply')}</button>}
          <button type="button" className={`${UI.btnGhost} cursor-pointer`} onClick={onClose}>{state.step === 'done' ? t('common.close') : t('tiers.resort.dismiss')}</button>
        </div>
      </div>
      {state.step === 'preview' && (lines.length === 0
        ? <p className="mt-3 font-mono text-xs text-text-secondary">{t('tiers.resort.none')}</p>
        : <div className="mt-3 font-mono text-xs text-text-secondary"><p className="text-text-muted">{t('tiers.resort.wouldMove')}</p><ul className="mt-1 grid gap-0.5">{lines.map((line) => <li key={line}>{line}</li>)}</ul></div>)}
      {state.step === 'done' && <p role="status" className="mt-3 text-sm text-success">{t('tiers.resort.applied', { count: state.count.toLocaleString('en-US') })}</p>}
      {state.step === 'error' && <p role="alert" className="mt-3 text-sm text-red-400">{state.why}</p>}
    </section>
  );
}
