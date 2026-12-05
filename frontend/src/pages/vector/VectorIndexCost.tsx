// Preflight cost estimate + live (daily) cost tracking, polled while a job runs.
import { useEffect, useState } from 'react';
import { getCostEstimate, getCosts } from '../../api/vector';
import { dailyCostLine, formatCost, topProviderCosts } from './lib/indexing';
import { errorText, type VectorCostEstimate, type VectorCostTracking } from './lib/types';
import { Card } from './ui';

export function VectorIndexCost({ indexing, pollMs = 2000 }: { indexing: boolean; pollMs?: number }) {
  const [estimate, setEstimate] = useState<VectorCostEstimate | null>(null);
  const [tracking, setTracking] = useState<VectorCostTracking | null>(null);
  const [estimateError, setEstimateError] = useState('');
  const [trackingError, setTrackingError] = useState('');

  useEffect(() => {
    let active = true;
    getCostEstimate()
      .then((next) => { if (active) setEstimate(next); })
      .catch((cause) => { if (active) setEstimateError(errorText(cause)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const load = () => getCosts()
      .then((next) => { if (active) setTracking(next); })
      .catch((cause) => { if (active) setTrackingError(errorText(cause)); });
    void load();
    if (!indexing) return () => { active = false; };
    const timer = window.setInterval(() => { void load(); }, pollMs);
    return () => { active = false; window.clearInterval(timer); };
  }, [indexing, pollMs]);

  const daily = tracking?.breakdown?.daily;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card label="Preflight" title="Cost before indexing">
        {estimate ? (
          <div className="grid gap-1 text-[13px] text-text-secondary">
            <p className="text-text-primary">{estimate.provider} / {estimate.model}: <span className="font-medium">{formatCost(estimate.estimatedUsd)}</span></p>
            <p className="font-mono text-xs">{estimate.formula}</p>
            {estimate.fallbackSummary && <p>{estimate.fallbackSummary}</p>}
            {estimate.recommendation && <p>{estimate.recommendation}</p>}
            {estimate.note && <p className="text-text-muted">{estimate.note}</p>}
            {estimate.providerEstimates && (
              <ul className="mt-2 grid gap-1">
                {Object.entries(estimate.providerEstimates).map(([provider, row]) => (
                  <li key={provider} className="font-mono text-xs">
                    <span className="text-accent">{provider}</span> · {row.model ?? 'default model'} · {formatCost(row.estimatedUsd)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : <p className="text-[13px] text-text-muted">{estimateError ? `Cost estimate unavailable: ${estimateError}` : 'Loading estimate…'}</p>}
      </Card>
      <Card label="Live" title="Cost tracking">
        {tracking ? (
          <div className="grid gap-1 text-[13px] text-text-secondary">
            <p className="text-text-primary">{dailyCostLine(daily)}</p>
            {topProviderCosts(daily).map((p) => (
              <p key={p.provider} className="font-mono text-xs">{p.provider}: {p.inputTokens.toLocaleString()} tokens · {formatCost(p.estimatedUsd)}</p>
            ))}
            {(daily?.inputTokens ?? 0) === 0 && <p className="text-text-muted">No metered indexing usage recorded yet.</p>}
          </div>
        ) : <p className="text-[13px] text-text-muted">{trackingError ? `Live cost tracking unavailable: ${trackingError}` : 'Loading usage…'}</p>}
      </Card>
    </div>
  );
}
