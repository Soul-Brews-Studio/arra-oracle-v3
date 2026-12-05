import { useCallback, useEffect, useState } from 'react';
import { PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { getHealth, getVectorHealth } from '../../api/ops';
import { errorText } from './envelope';
import {
  databasePath, databaseStatus, formatSeconds, healthUptimeSeconds, pluginRows, pluginsStatus, serverStatus,
  subsystemRows, vectorStatus, type HealthView, type VectorHealthView,
} from './statusModel';
import { Card, Field, PluginList, ProxyList, StatusBadge, StatusPill, SubsystemList } from './StatusParts';

type PageState = 'loading' | 'ready' | 'error';

export function StatusPage() {
  const [state, setState] = useState<PageState>('loading');
  const [health, setHealth] = useState<HealthView | null>(null);
  const [vector, setVector] = useState<VectorHealthView | null>(null);
  const [error, setError] = useState('');
  const [vectorError, setVectorError] = useState('');

  const load = useCallback(async (signal?: { cancelled: boolean }) => {
    setError('');
    setVectorError('');
    const [h, v] = await Promise.allSettled([getHealth(), getVectorHealth()]);
    if (signal?.cancelled) return;
    if (h.status === 'fulfilled') {
      setHealth(h.value);
      setState('ready');
    } else {
      setError(errorText(h.reason));
      setState('error');
    }
    if (v.status === 'fulfilled') setVector(v.value);
    else setVectorError(errorText(v.reason));
  }, []);

  useEffect(() => {
    const signal = { cancelled: false };
    void load(signal);
    return () => { signal.cancelled = true; };
  }, [load]);

  const refresh = (
    <button
      type="button"
      onClick={() => { setState('loading'); void load(); }}
      disabled={state === 'loading'}
      className="bg-bg-card border border-border text-text-secondary px-4 py-2 rounded-lg cursor-pointer text-[13px] transition-all duration-200 hover:text-text-primary hover:border-accent disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {state === 'loading' ? 'Checking…' : 'Refresh'}
    </button>
  );

  return (
    <PageShell width="wide">
      <PageHeader
        title="Server Status"
        subtitle="Live health from GET /api/v1/health"
        actions={<>{health && <StatusPill status={serverStatus(health)} />}{refresh}</>}
      />

      {state === 'loading' && !health && (
        <div className="text-center text-sm text-text-secondary py-12">Loading server health…</div>
      )}
      {state === 'error' && (
        <div className="px-4 py-3 rounded-lg text-sm mb-6 border border-red-400/25 bg-red-400/10 text-red-300">
          Could not load server health: {error}
        </div>
      )}

      {health && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mb-6">
            <StatusBadge label="Server" status={serverStatus(health)} />
            <StatusBadge label="Database" status={databaseStatus(health)} />
            <StatusBadge label="Vector" status={vectorStatus(health)} />
            <StatusBadge label="Plugins" status={pluginsStatus(health)} />
          </div>
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mb-6">
            <Field label="Name" value={health.server} />
            <Field label="Version" value={health.version} />
            <Field label="Port" value={health.port} />
            <Field label="Uptime" value={formatSeconds(healthUptimeSeconds(health))} />
            <Field label="MCP tools" value={health.mcpToolCount ?? health.mcp?.toolCount} />
            <Field label="Plugins" value={health.pluginCount ?? health.plugins?.count} />
            <Field label="Oracle" value={health.oracle} />
            <Field label="DB path" value={databasePath(health)} />
          </dl>
          <Card title="Subsystems" subtitle="Each check the server runs, critical ones first.">
            <SubsystemList rows={subsystemRows(health)} />
          </Card>
          <Card title="Plugin health" subtitle="Unhealthy plugins are listed first.">
            <PluginList items={pluginRows(health)} />
          </Card>
          <Card title="Proxy status" subtitle="Vector proxy and registered proxy services from /api/v1/vector/health.">
            {vectorError && (
              <p className="mb-3 rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-sm text-amber-300">{vectorError}</p>
            )}
            <ProxyList vector={vector} />
          </Card>
        </>
      )}
    </PageShell>
  );
}
