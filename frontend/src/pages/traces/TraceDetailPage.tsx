import { useEffect, useState } from 'react';
import { loadTrace } from './api';
import { NO_EXTRAS, distillAndReload, loadExtras, type TraceExtras } from './detail';
import { TraceDetailView } from './TraceDetailView';
import type { TraceDetail } from './types';

/** Route /traces/:id. The trace first; its chain, family and document ids after, from the trace's own space. */
export function TraceDetailPage({ id }: { id: string }) {
  const [trace, setTrace] = useState<TraceDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [distillError, setDistillError] = useState('');
  const [busy, setBusy] = useState(false);
  const [extras, setExtras] = useState<TraceExtras>(NO_EXTRAS);

  useEffect(() => {
    let live = true;
    setStatus('loading'); setError(''); setExtras(NO_EXTRAS);
    void loadTrace(id).then(async (r) => {
      if (!live) return;
      if (!r.ok) { setError(r.message); setStatus('error'); return; }
      setTrace(r.data); setStatus('ready');
      const more = await loadExtras(r.data);
      if (live) setExtras(more);
    });
    return () => { live = false; };
  }, [id]);

  async function distill(awakening: string, promote: boolean) {
    if (!trace) return;
    setBusy(true); setDistillError('');
    const r = await distillAndReload(trace, awakening, promote);
    if (r.ok) setTrace(r.data); else setDistillError(r.message);
    setBusy(false);
  }

  return <TraceDetailView trace={trace} status={status} error={status === 'error' ? error : distillError} busy={busy} extras={extras} onDistill={distill} />;
}
