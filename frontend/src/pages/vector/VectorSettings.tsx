// Vector settings: master switch + backend, per-collection config, providers + services.
import { UI } from '@ui-oracle/shared-ui';
import { patchVectorConfig, reloadVectorConfig } from '../../api/vector';
import {
  adapterStatus, currentAdapter, enabledSummary, healthStats, patchAllCollections, SWITCHABLE_BACKENDS,
} from './lib/config';
import { useVectorConfig } from './useVectorConfig';
import { VectorConfigRows } from './VectorConfigRows';
import { VectorProviders } from './VectorProviders';
import { Card, Field, Loading, Notice, Stat } from './ui';

export function VectorSettings() {
  const cfg = useVectorConfig();
  const { config, rows, busy } = cfg;
  const allEnabled = rows.length > 0 && rows.every((r) => r.enabled);
  const adapter = currentAdapter(rows);
  const stats = healthStats(rows);
  const runtime = config?.state;

  function toggleAll(enabled: boolean) {
    if (!config) return;
    void cfg.run('toggle', () => patchVectorConfig(patchAllCollections(config, { enabled })),
      `Vector search ${enabled ? 'enabled' : 'disabled'} across configured collections.`);
  }
  function switchBackend(next: string) {
    if (!config) return;
    const target = SWITCHABLE_BACKENDS.find((a) => a === next);
    if (!target) return;
    void cfg.run('backend', () => patchVectorConfig(patchAllCollections(config, { adapter: target })),
      `Switched configured vector collections to ${target}.`);
  }

  return (
    <div className="flex flex-col gap-4">
      {cfg.error && <Notice tone="err" title="Vector config request failed.">{cfg.error}</Notice>}
      {cfg.message && <Notice tone="ok">{cfg.message}</Notice>}
      {cfg.loading && !config ? <Loading>Loading vector config…</Loading> : (
        <>
          <Card label="Vector search" title="Enable and choose a backend"
            actions={<button type="button" className={UI.btn} disabled={Boolean(busy)}
              onClick={() => void cfg.run('reload', reloadVectorConfig, 'Reloaded vector config cache.', false)}>
              {busy === 'reload' ? 'Reloading…' : 'Reload config'}
            </button>}>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Source">{config?.source ?? 'unknown'}</Stat>
              <Stat label="Engine">{config?.engine ?? 'unknown'}</Stat>
              <Stat label="Primary">{runtime?.primary ?? 'none'}</Stat>
              <Stat label="Runtime">{runtime?.ready ? 'ready' : 'not ready'}</Stat>
            </dl>
            {runtime?.reason && (
              <p className="mt-2 text-[13px] text-[#fbbf24]">State: {runtime.reason}{runtime.recommendedAction ? ` · ${runtime.recommendedAction}` : ''}</p>
            )}
            <div className="mt-4 flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 text-sm text-text-primary">
                <input type="checkbox" className={UI.toggle} checked={allEnabled} disabled={Boolean(busy) || !rows.length}
                  onChange={(e) => toggleAll(e.target.checked)} />
                {busy === 'toggle' ? 'Saving…' : allEnabled ? 'Enabled' : 'Disabled'}
              </label>
              <div className="w-48">
                <Field label="Backend adapter">
                  <select className={UI.select} value={SWITCHABLE_BACKENDS.some((a) => a === adapter) ? adapter : ''}
                    disabled={Boolean(busy) || !rows.length} onChange={(e) => switchBackend(e.target.value)}>
                    {!SWITCHABLE_BACKENDS.some((a) => a === adapter) && <option value="">{adapter}</option>}
                    {SWITCHABLE_BACKENDS.map((a) => <option key={a} value={a}>{a}</option>)}
                  </select>
                </Field>
              </div>
            </div>
            <p className="mt-3 font-mono text-xs text-text-muted">{enabledSummary(rows)} · {adapterStatus(rows)}</p>
          </Card>
          <Card label="Connections" title="Health">
            <p className="text-sm text-text-secondary">{stats.summary}</p>
            <div className="mt-2 grid gap-2">
              {rows.filter((r) => r.enabled && !r.health?.ok).map((r) => (
                <Notice key={r.key} tone="err" title={`${r.key}: ${r.adapter} connection down`}>
                  {r.endpoint || r.health?.endpoint || 'no endpoint configured'} · {r.health?.error || `Start ${r.adapter} or update the endpoint, then Test.`}
                </Notice>
              ))}
              {stats.enabled > 0 && stats.down === 0 && <p className="text-[13px] text-[#4ade80]">All enabled vector connections are healthy.</p>}
            </div>
          </Card>
          <VectorConfigRows cfg={cfg} />
        </>
      )}
      <VectorProviders />
    </div>
  );
}
