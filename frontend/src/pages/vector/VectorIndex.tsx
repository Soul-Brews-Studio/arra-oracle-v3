// Index manager: active job + progress (polled every 2s while running), cost, per-model reindex.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { getIndexModels, getIndexStatus, startIndex } from '../../api/vector';
import {
  formatIndexEta, gapLabel, isIndexing, jobNotice, progressFor, statusSummary, syncState,
} from './lib/indexing';
import { errorText, type VectorIndexModelEntry, type VectorIndexStatusResponse } from './lib/types';
import { VectorIndexCost } from './VectorIndexCost';
import { UI } from '@ui-oracle/shared-ui';
import { Card, Loading, Notice, ProgressBar, Stat } from './ui';

export function VectorIndex() {
  const [models, setModels] = useState<Record<string, VectorIndexModelEntry>>({});
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<VectorIndexStatusResponse | null>(null);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState<string | null>(null);
  const entries = useMemo(() => Object.entries(models).sort(([a], [b]) => a.localeCompare(b)), [models]);
  const indexing = isIndexing(status);
  const notice = jobNotice(status);
  const firstModel = entries[0]?.[0];

  const refreshStatus = useCallback(async () => {
    const next = await getIndexStatus();
    setStatus(next);
    return next;
  }, []);

  const loadModels = useCallback(() => {
    setLoading(true);
    getIndexModels()
      .then((res) => setModels(res.models ?? {}))
      .catch((cause) => setError(errorText(cause)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadModels();
    refreshStatus().catch((cause) => setError(errorText(cause)));
  }, [loadModels, refreshStatus]);

  useEffect(() => {
    if (!indexing) return;
    const timer = window.setInterval(() => {
      refreshStatus().catch((cause) => setError(errorText(cause)));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [indexing, refreshStatus]);

  // When a job finishes, the counts changed: reload the registry once.
  useEffect(() => {
    if (status?.status === 'completed') loadModels();
  }, [status?.status, loadModels]);

  async function reindex(key: string) {
    setStarting(key);
    setError('');
    try {
      await startIndex(key);
      await refreshStatus();
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setStarting(null);
    }
  }

  const blocked = indexing || Boolean(starting);

  return (
    <div className="flex flex-col gap-4">
      <Card label="Index manager" title="Active job"
        actions={<>
          <button type="button" className={UI.btnPrimary} disabled={!firstModel || blocked} onClick={() => firstModel && void reindex(firstModel)}>
            Index now{firstModel ? ` (${firstModel})` : ''}
          </button>
          <button type="button" className={UI.btn} onClick={() => void refreshStatus().catch((c) => setError(errorText(c)))}>Refresh</button>
        </>}>
        <p className="text-sm text-text-primary">{statusSummary(status)}</p>
        <p className="mt-1 text-[13px] text-[#fbbf24]">Gap: {gapLabel(models, status)}</p>
        {status && status.status !== 'idle' && (
          <div className="mt-3 grid gap-2">
            <ProgressBar percent={progressFor(status)} />
            <p className="font-mono text-xs text-text-muted">
              {status.current}/{status.total} docs · {status.docsPerSec} docs/sec · ETA {formatIndexEta(status.eta)}
            </p>
          </div>
        )}
      </Card>
      {notice && <Notice tone={notice.tone} title={notice.title}>{notice.detail}</Notice>}
      {error && <Notice tone="err" title="Vector indexing failed.">{error}</Notice>}
      <VectorIndexCost indexing={indexing} />
      {loading ? <Loading>Loading vector collections…</Loading> : entries.length === 0 ? (
        <Notice tone="muted">No vector collections reported.</Notice>
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
          {entries.map(([key, model]) => {
            const active = indexing && status?.model === key;
            return (
              <article key={key} className="min-w-0 bg-bg-card border border-border rounded-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-mono font-medium text-accent [overflow-wrap:anywhere]">{key}</h3>
                    <p className="text-xs text-text-muted [overflow-wrap:anywhere]">{model.collection}</p>
                  </div>
                  <button type="button" className={UI.btnXs} disabled={blocked} onClick={() => void reindex(key)}>
                    {starting === key ? 'Starting…' : active ? 'Reindexing…' : 'Reindex'}
                  </button>
                </div>
                <dl className="mt-3 grid grid-cols-2 gap-2">
                  <Stat label="Model">{model.model}</Stat>
                  <Stat label="Adapter">{model.adapter}</Stat>
                  <Stat label="Docs">{(model.count ?? 0).toLocaleString()}</Stat>
                  <Stat label="Sync">{syncState(model)}</Stat>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
