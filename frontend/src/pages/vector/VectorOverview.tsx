// Vector overview: stats, health (providers/services/storage/freshness), per-collection cards.
import { useEffect, useMemo, useState } from 'react';
import { AppLink, EmptyState, UI } from '@ui-oracle/shared-ui';
import { getEmbedders, getIndexModels, getVectorHealth } from '../../api/vector';
import {
  buildVectorCollectionCards, docCountLabel, docsLabel, freshnessLine, pendingLine, providerSummary,
  serviceDetail, serviceSummary, storageSummary, vectorDashboardSummary, whenText, type VectorCollectionCard,
} from './lib/dashboard';
import { embedderHealthPill, embedderHealthSummary, type EmbedderRow } from './lib/embedders';
import { errorText, type LoadState, type VectorHealthResponse, type VectorIndexModelsResponse } from './lib/types';
import type { VectorExportFormatOption } from './lib/exporting';
import { useVectorExport } from './useVectorExport';
import { Card, Loading, Notice, Pill, Stat } from './ui';
import { VectorEmbedderChoice } from './VectorEmbedderChoice';
import { VectorEmbedders } from './VectorEmbedders';

export function VectorOverview() {
  const [models, setModels] = useState<VectorIndexModelsResponse | null>(null);
  const [health, setHealth] = useState<VectorHealthResponse | null>(null);
  const [services, setServices] = useState<EmbedderRow[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState('');
  const exporter = useVectorExport();

  function load() {
    setState('loading');
    setError('');
    Promise.allSettled([getIndexModels(), getVectorHealth(), getEmbedders()]).then(([m, h, e]) => {
      if (m.status === 'fulfilled') setModels(m.value);
      if (h.status === 'fulfilled') setHealth(h.value);
      if (e.status === 'fulfilled') setServices(e.value);
      const failed = [m, h, e].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      if (failed) setError(errorText(failed.reason));
      setState(m.status === 'fulfilled' ? 'ready' : 'error');
    });
  }
  useEffect(load, []);

  const cards = useMemo(() => buildVectorCollectionCards(models, health), [models, health]);
  const summary = vectorDashboardSummary(cards, state);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-mono text-sm text-text-secondary">{summary}</span>
        <div className="flex gap-2">
          {cards.length > 0 && cards.every((c) => !c.count) && (
            <AppLink to="/vector/first-run" className={UI.btn}>First run</AppLink>
          )}
          <button type="button" className={UI.btn} onClick={load} disabled={state === 'loading'}>Refresh</button>
        </div>
      </div>
      {error && <Notice tone="err" title="Could not load all vector status.">{error}</Notice>}
      {exporter.error && <Notice tone="err" title="Vector export failed.">{exporter.error}</Notice>}
      {state === 'loading' && !models ? <Loading>Loading vector status…</Loading> : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            <Card label="Stats" title="Collections">
              <dl className="grid gap-3">
                <Stat label="Total docs">{docsLabel(cards)}</Stat>
                <Stat label="Models">{cards.length}</Stat>
                <Stat label="Checked">{whenText(health?.checked_at)}</Stat>
              </dl>
            </Card>
            <HealthCard health={health} />
          </div>
          <VectorEmbedders onChanged={() => void getEmbedders().then(setServices, () => {})} />
          {cards.length === 0 ? (
            <EmptyState title="No vector collections are registered.">
              <AppLink to="/vector/first-run" className="text-accent">Run first-time setup</AppLink>, or configure
              collections in <AppLink to="/storage" className="text-accent">Settings › Storage</AppLink>.
            </EmptyState>
          ) : (
            <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,18rem),1fr))]">
              {cards.map((card) => (
                <CollectionCard key={card.key} card={card} formats={exporter.formats} services={services}
                  healthKnown={health !== null} onChanged={load} canExport={exporter.admin}
                  busy={exporter.downloading[card.collection]} onExport={exporter.exportCollection} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function HealthCard({ health }: { health: VectorHealthResponse | null }) {
  return (
    <Card label="Health" title="Providers, services, storage">
      <dl className="grid gap-3 sm:grid-cols-2">
        <Stat label="Embedding providers">{providerSummary(health?.providers)}</Stat>
        <Stat label="Services">{serviceSummary(health?.services)}</Stat>
        <Stat label="Embedding services">{embedderHealthSummary(health?.embedders)}</Stat>
        <Stat label="Storage backends">{storageSummary(health?.storage)}</Stat>
        <Stat label="Index freshness">{freshnessLine(health?.freshness)}</Stat>
        <Stat label="Docs pending">{pendingLine(health?.freshness)}</Stat>
        <Stat label="Last indexed">{whenText(health?.freshness?.lastIndexed)}</Stat>
      </dl>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {health?.providers?.map((p) => <Pill key={p.type} tone={p.available ? 'ok' : 'err'}>{p.type}</Pill>)}
        {health?.services?.map((s) => <Pill key={s.name} tone={s.status === 'green' ? 'ok' : s.status === 'yellow' ? 'warn' : 'err'}>{serviceDetail(s)}</Pill>)}
        {health?.embedders?.map((e) => { const pill = embedderHealthPill(e); return <Pill key={e.name} tone={pill.tone}>{pill.text}</Pill>; })}
        {health?.storage?.map((s) => <Pill key={s.adapter} tone={s.status === 'green' ? 'ok' : 'err'}>{s.adapter}: {s.healthy}/{s.total}</Pill>)}
      </div>
    </Card>
  );
}

function CollectionCard({ card, formats, services, healthKnown, canExport, busy, onExport, onChanged }: {
  card: VectorCollectionCard;
  formats: VectorExportFormatOption[];
  services: EmbedderRow[];
  healthKnown: boolean;
  /** The export routes are for a store admin: anyone else gets no export row. */
  canExport: boolean;
  onChanged: () => void;
  busy?: string;
  onExport: (collection: string, format: string) => void;
}) {
  const [format, setFormat] = useState(formats[0]?.format ?? 'json');
  return (
    <article className={`${UI.tile}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-mono text-[11px] uppercase tracking-wider text-text-muted">{card.key}</div>
          <h3 className="font-medium text-text-primary [overflow-wrap:anywhere]">{card.collection}</h3>
        </div>
        <Pill tone={card.healthy ? 'ok' : 'err'}>{card.healthLabel}</Pill>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-2">
        <Stat label="Adapter">{card.adapter}</Stat>
        <Stat label="Model">{card.model}</Stat>
        <Stat label="Docs">{docCountLabel(card.count)}</Stat>
      </dl>
      {card.healthDetail && <p className="mt-2 text-xs text-[#ef4444] [overflow-wrap:anywhere]">{card.healthDetail}</p>}
      <VectorEmbedderChoice collectionKey={card.key} current={card.service} services={services} known={healthKnown} onChanged={onChanged} />
      {canExport && <div className="mt-3 flex gap-2">
        <select aria-label={`Export format for ${card.collection}`} className={`${UI.select} min-w-0 flex-1`}
          value={format} disabled={Boolean(busy)} onChange={(e) => setFormat(e.target.value)}>
          {formats.map((f) => <option key={f.format} value={f.format}>{f.label}</option>)}
        </select>
        <button type="button" className={UI.btn} disabled={Boolean(busy)} onClick={() => onExport(card.collection, format)}>
          {busy ? 'Exporting…' : 'Export'}
        </button>
      </div>}
    </article>
  );
}
