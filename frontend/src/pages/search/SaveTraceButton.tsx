import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ALL_SPACES, getTenant, UI, useT } from '@ui-oracle/shared-ui';
import { saveSearchAsTrace } from '../../api/traces';
import { runSave, type Saver, type SaveTraceState } from './saveTraceFlow';

export type { SaveTraceState } from './saveTraceFlow';

type Translate = (key: string) => string;

/**
 * What the button area shows. The click handler is the page's; a saved trace is a link, so a second click opens it.
 * everything: the page reads "Everything" (#3299). A write there carries no space and would land in the default one,
 * whatever space each hit came from, so the button is off and says why.
 */
export function SaveTraceView({ state, onSave, t, everything = false }: { state: SaveTraceState; onSave: () => void; t: Translate; everything?: boolean }) {
  if (state.status === 'saved') {
    return (
      <span className="flex items-center gap-2 text-sm" data-trace-saved={state.traceId}>
        <span className="text-text-secondary">{t('search.trace.saved')}</span>
        <Link to={`/traces/${state.traceId}`} className="text-accent hover:underline" data-trace-link>{t('search.trace.open')}</Link>
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 text-sm">
      <button type="button" className={UI.btnGhost} disabled={everything || state.status === 'saving'} onClick={onSave} data-save-trace
        title={everything ? t('search.trace.everythingHint') : undefined}>
        {state.status === 'saving' ? t('search.trace.saving') : t('search.trace.save')}
      </button>
      {everything && <span className="text-text-muted" data-trace-everything>{t('search.trace.everythingHint')}</span>}
      {state.status === 'error' && <span className="text-red-400" data-trace-error>{t('search.trace.failed')}: {state.message}</span>}
    </span>
  );
}

/** "Save as trace": one click posts the query and what it found. saver is for tests; the page uses the API. */
export function SaveTraceButton({ query, results, saver }: { query: string; results: unknown[]; saver?: Saver }) {
  const t = useT();
  const [state, setState] = useState<SaveTraceState>({ status: 'idle' });
  const current = useRef(state);
  const set = (next: SaveTraceState) => { current.current = next; setState(next); };
  const save = () => runSave(() => current.current, set, saver ?? (() => saveSearchAsTrace(query, results)));
  return <SaveTraceView state={state} onSave={save} t={t} everything={getTenant() === ALL_SPACES} />;
}
