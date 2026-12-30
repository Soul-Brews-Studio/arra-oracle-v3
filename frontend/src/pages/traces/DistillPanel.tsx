import { useState } from 'react';
import { AppLink, UI, useT } from '@ui-oracle/shared-ui';
import { docHref } from './docLink';
import type { TraceDetail } from './types';

export interface DistillPanelProps {
  trace: TraceDetail;
  busy?: boolean;
  /** The server's words when the last attempt failed. */
  error?: string;
  onDistill: (awakening: string, promote: boolean) => void;
}

/** Where the awakening went: the text, the learning it became, and when. */
export function Distilled({ trace }: { trace: Pick<TraceDetail, 'awakening' | 'distilledToId' | 'distilledAt' | 'status'> }) {
  const t = useT();
  return (
    <section data-distilled className="mb-6 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4 md:p-6">
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-amber-300">{t('traces.awakening')}</h3>
      {trace.awakening && <p className="m-0 whitespace-pre-wrap leading-relaxed text-text-primary">{trace.awakening}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-text-secondary">
        {trace.distilledAt ? <span>{t('traces.distilledAt', { when: new Date(trace.distilledAt).toLocaleString() })}</span> : null}
        {trace.distilledToId
          ? <AppLink to={docHref(trace.distilledToId)} data-learning-link={trace.distilledToId} className="text-accent">{t('traces.learning.open')}</AppLink>
          : trace.status === 'distilled' && <span data-learning-none>{t('traces.learning.none')}</span>}
      </div>
    </section>
  );
}

/**
 * A distilled trace shows what it taught and the learning it became. One that is not distilled yet gets the form:
 * write what it taught (an awakening it already carries is shown above and starts the text), choose whether it also
 * becomes a learning, press Distill.
 */
export function DistillPanel({ trace, busy, error, onDistill }: DistillPanelProps) {
  const t = useT();
  const [text, setText] = useState(trace.awakening ?? '');
  const [promote, setPromote] = useState(true);
  if (trace.status === 'distilled') return <Distilled trace={trace} />;
  return (
    <>
      {trace.awakening && <Distilled trace={trace} />}
      <section data-distill-panel className={`mb-6 ${UI.card}`}>
        <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-accent">{t('traces.distill.title')}</h3>
        <p className="mb-3 mt-0 text-xs text-text-muted">{t('traces.distill.hint')}</p>
        <label className="mb-1 block text-xs text-text-secondary" htmlFor="trace-awakening">{t('traces.distill.awakening')}</label>
        <textarea id="trace-awakening" className={`${UI.textarea} mb-3 min-h-24`} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('traces.distill.placeholder')} />
        <label className="mb-3 flex items-center gap-2 text-sm text-text-secondary">
          <input type="checkbox" className={UI.checkbox} checked={promote} onChange={(e) => setPromote(e.target.checked)} />
          {t('traces.distill.promote')}
        </label>
        {error && <div role="alert" className="mb-3 text-sm text-danger-ink">{error}</div>}
        <button type="button" className={UI.btnPrimary} disabled={busy || !text.trim()} onClick={() => onDistill(text.trim(), promote)}>
          {busy ? t('common.loading') : t('traces.distill.button')}
        </button>
      </section>
    </>
  );
}
