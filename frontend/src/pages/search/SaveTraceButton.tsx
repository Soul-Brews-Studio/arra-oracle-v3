import { useState } from 'react';
import { Link } from 'react-router-dom';
import { UI, useT } from '@ui-oracle/shared-ui';
import { saveSearchAsTrace } from '../../api/traces';

export type SaveTraceState = { status: 'idle' } | { status: 'saving' } | { status: 'saved'; traceId: string } | { status: 'error'; message: string };

type Translate = (key: string) => string;

/** What the button area shows. The click handler is the page's; a saved trace is a link, so a second click opens it. */
export function SaveTraceView({ state, onSave, t }: { state: SaveTraceState; onSave: () => void; t: Translate }) {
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
      <button type="button" className={UI.btnGhost} disabled={state.status === 'saving'} onClick={onSave} data-save-trace>
        {state.status === 'saving' ? t('search.trace.saving') : t('search.trace.save')}
      </button>
      {state.status === 'error' && <span className="text-red-400" data-trace-error>{t('search.trace.failed')}: {state.message}</span>}
    </span>
  );
}

/** "Save as trace": one click posts the query and what it found. Results or query change = a fresh button. */
export function SaveTraceButton({ query, results }: { query: string; results: unknown[] }) {
  const t = useT();
  const [state, setState] = useState<SaveTraceState>({ status: 'idle' });

  async function save() {
    if (state.status === 'saving' || state.status === 'saved') return;
    setState({ status: 'saving' });
    try {
      setState({ status: 'saved', traceId: await saveSearchAsTrace(query, results) });
    } catch (error) {
      setState({ status: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }
  return <SaveTraceView state={state} onSave={save} t={t} />;
}
