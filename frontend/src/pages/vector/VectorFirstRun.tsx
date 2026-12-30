// Optional first-run wizard: Welcome → Backend → Vault + index → Done.
// sqlite-vec is chosen automatically by the backend; this page reviews it and starts the first index.
import { useEffect, useState } from 'react';
import { AppLink, UI } from '@ui-oracle/shared-ui';
import { getStats, reloadVectorConfig, startIndex } from '../../api/vector';
import {
  FIRST_RUN_STEPS, firstRunCopy, firstRunReadiness, readFirstRunComplete, resolveFirstRun, writeFirstRunComplete,
  type FirstRunStep,
} from './lib/firstRun';
import { errorText, type VectorStatsResponse } from './lib/types';
import { useVectorConfig } from './useVectorConfig';
import { Card, Loading, Notice, Stat } from './ui';

export function VectorFirstRun() {
  const cfg = useVectorConfig();
  const [step, setStep] = useState<FirstRunStep>(0);
  const [stats, setStats] = useState<VectorStatsResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [complete, setComplete] = useState(readFirstRunComplete);
  const resolution = resolveFirstRun(cfg.config, cfg.rows, stats);

  useEffect(() => {
    let active = true;
    getStats().then((s) => { if (active) setStats(s); }).catch(() => {});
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
          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <Stat label="Primary collection">{resolution.collection}</Stat>
            <Stat label="Already indexed">{resolution.count.toLocaleString()} vectors</Stat>
          </dl>
        )}
        {step === 3 && (
          <div className="mt-4 flex flex-wrap gap-2">
            <AppLink to="/vector" className={UI.btnPrimary}>Open Vector overview</AppLink>
            <AppLink to="/vector/index" className={UI.btn}>Open Index tab</AppLink>
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-border pt-4">
          <button type="button" className={UI.btn} disabled={step === 0 || busy} onClick={() => setStep((step - 1) as FirstRunStep)}>Back</button>
          {step === 0 && <button type="button" className={UI.btnPrimary} disabled={busy} onClick={() => void detect()}>{busy ? 'Detecting…' : 'Detect local defaults'}</button>}
          {step === 2 && <button type="button" className={UI.btnPrimary} disabled={busy} onClick={() => void index()}>{busy ? 'Starting…' : `Start indexing ${resolution.key}`}</button>}
          {step < 3 && <button type="button" className={UI.btn} disabled={busy} onClick={() => setStep((step + 1) as FirstRunStep)}>Next</button>}
          {complete && <button type="button" className={UI.btn} onClick={reset}>Reset setup flag</button>}
        </div>
      </Card>
      {message && <Notice tone="ok">{message}</Notice>}
      {(error || cfg.error) && <Notice tone="err" title="First-run step failed.">{error || cfg.error}</Notice>}
    </div>
  );
}
