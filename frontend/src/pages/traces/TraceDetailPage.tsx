import { useEffect, useState } from 'react';
import { distillTrace, loadLinkedChain, loadTrace } from './api';
import { TraceDetailView } from './TraceDetailView';
import type { TraceDetail } from './types';

/** Route /traces/:id. Distilling posts the awakening, then reads the trace again so the status, text and learning link come from the server. */
export function TraceDetailPage({ id }: { id: string }) {
  const [trace, setTrace] = useState<TraceDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [chain, setChain] = useState<{ chain: TraceDetail[]; position: number }>({ chain: [], position: 0 });

  useEffect(() => {
    let live = true;
    setStatus('loading'); setError('');
    void loadTrace(id).then((r) => {
      if (!live) return;
      if (r.ok) { setTrace(r.data); setStatus('ready'); } else { setError(r.message); setStatus('error'); }
    });
    void loadLinkedChain(id).then((r) => { if (live && r.ok) setChain(r.data); });
    return () => { live = false; };
  }, [id]);

  async function distill(awakening: string, promote: boolean) {
    setBusy(true); setError('');
    const r = await distillTrace(id, awakening, promote);
    if (r.ok) {
      const fresh = await loadTrace(id);
      if (fresh.ok) setTrace(fresh.data);
      else setTrace((old) => old && { ...old, status: 'distilled', awakening, distilledToId: r.data.learningId ?? old.distilledToId, distilledAt: Date.now() });
    } else setError(r.message);
    setBusy(false);
  }

  return <TraceDetailView trace={trace} status={status} error={error} busy={busy} chain={chain.chain} position={chain.position} onDistill={distill} />;
}
