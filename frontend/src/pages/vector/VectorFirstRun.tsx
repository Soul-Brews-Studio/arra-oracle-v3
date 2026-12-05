// Optional first-run wizard: Welcome → Backend → Vault + index (cost) → Done.
// sqlite-vec is chosen automatically by the backend; this page reviews it and starts the first index.
import { useEffect, useState } from 'react';
import { AppLink } from '@ui-oracle/shared-ui';
import { getCostEstimate, getStats, reloadVectorConfig, startIndex } from '../../api/vector';
import {
  FIRST_RUN_STEPS, firstRunCopy, firstRunReadiness, readFirstRunComplete, resolveFirstRun, writeFirstRunComplete,
  type FirstRunStep,
} from './lib/firstRun';
import { formatCost } from './lib/indexing';
import { errorText, type VectorCostEstimate, type VectorStatsResponse } from './lib/types';
import { useVectorConfig } from './useVectorConfig';
import { Card, ghostBtn, Loading, Notice, primaryBtn, Stat } from './ui';

export function VectorFirstRun() {
  const cfg = useVectorConfig();
  const [step, setStep] = useState<FirstRunStep>(0);
  const [stats, setStats] = useState<VectorStatsResponse | null>(null);
  const [cost, setCost] = useState<VectorCostEstimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(readFirstRunComplete);
  const resolution = resolveFirstRun(cfg.config, cfg.rows, stats);

  useEffect(() => {
    let active = true;
    Promise.allSettled([getStats(), getCostEstimate()]).then(([s, c]) => {
      if (!active) return;
      if (s.status === 'fulfilled') setStats(s.value);
      if (c.status === 'fulfilled') setCost(c.value);
    });
    return () => { active = false; };
  }, []);

  async function detect() {
    setBusy(true);
    setError('');
    try {
      await reloadVectorConfig();
      await cfg.load();
      setMessage('Local backend refreshed. Review collection health and continue.');
      setStep(1);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  async function index() {
    setBusy(true);
    setError('');
    try {
      await startIndex(resolution.key);
      writeFirstRunComplete(true);
      setComplete(true);
      setMessage(`Started indexing ${resolution.key}. Track progress in the Index tab.`);
      setStep(3);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    writeFirstRunComplete(false);
    setComplete(false);
    setStep(0);
    setMessage('');
  }

  if (cfg.loading && !cfg.config) return <Loading>Loading first-run vector config…</Loading>;

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Card label={`Step ${step + 1} of ${FIRST_RUN_STEPS.length}`} title={FIRST_RUN_STEPS[step]}
        actions={<ol className="flex gap-1.5" aria-label="First-run steps">
          {FIRST_RUN_STEPS.map((s, i) => <li key={s} className={`h-1.5 w-8 rounded-full ${i <= step ? 'bg-accent' : 'bg-white/10'}`} />)}
        </ol>}>
        <p className="text-sm text-text-secondary">{firstRunCopy(step, resolution)}</p>
        <p className="mt-2 font-mono text-xs text-text-muted">{firstRunReadiness(cfg.rows)}</p>
        <p className="mt-1 font-mono text-xs text-text-muted">
          {complete ? 'Setup was marked complete on this device.' : 'Setup has not been completed on this device.'}
        </p>

        {step === 1 && (
          <dl className="mt-4 grid gap-3 sm:grid-cols-3">
            <Stat label="Engine">{resolution.engine}</Stat>
            <Stat label="Resolved from">{resolution.source}</Stat>
            <Stat label="Primary collection">{resolution.collection}</Stat>
          </dl>
        )}
        {step === 2 && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <dl className="grid gap-3">
              <Stat label="Primary collection">{resolution.collection}</Stat>
              <Stat label="Already indexed">{resolution.count.toLocaleString()} vectors</Stat>
            </dl>
            <div className="text-[13px] text-text-secondary">
              <div className="font-mono text-[11px] uppercase tracking-wider text-text-muted">Estimated embedding cost</div>
              {cost ? (
                <div className="mt-1 grid gap-1">
                  <p>{cost.docs.toLocaleString()} docs · {cost.totalTokens.toLocaleString()} tokens</p>
                  <p className="text-text-primary">{cost.provider} / {cost.model}: {formatCost(cost.estimatedUsd)}</p>
                  {cost.recommendation && <p>{cost.recommendation}</p>}
                  {cost.note && <p className="text-text-muted">{cost.note}</p>}
                </div>
              ) : <p className="mt-1 text-text-muted">Cost estimate unavailable.</p>}
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <AppLink to="/vector" className={primaryBtn}>Open Vector overview</AppLink>
            <AppLink to="/vector/index" className={ghostBtn}>Open Index tab</AppLink>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          <button type="button" className={ghostBtn} disabled={step === 0 || busy} onClick={() => setStep((step - 1) as FirstRunStep)}>Back</button>
          {step === 0 && <button type="button" className={primaryBtn} disabled={busy} onClick={() => void detect()}>{busy ? 'Detecting…' : 'Detect local defaults'}</button>}
          {step === 2 && <button type="button" className={primaryBtn} disabled={busy} onClick={() => void index()}>{busy ? 'Starting…' : `Start indexing ${resolution.key}`}</button>}
          {step < 3 && <button type="button" className={ghostBtn} disabled={busy} onClick={() => setStep((step + 1) as FirstRunStep)}>Next</button>}
          {complete && <button type="button" className={ghostBtn} onClick={reset}>Reset setup flag</button>}
        </div>
      </Card>
      {message && <Notice tone="ok">{message}</Notice>}
      {(error || cfg.error) && <Notice tone="err" title="First-run step failed.">{error || cfg.error}</Notice>}
    </div>
  );
}
