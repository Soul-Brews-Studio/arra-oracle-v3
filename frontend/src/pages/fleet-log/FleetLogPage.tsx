import { useEffect, useMemo, useState } from 'react';
import { PageHeader, PageShell, Segmented } from '@ui-oracle/shared-ui';
import {
  mockFleetThread,
  searchMockFleetMessages,
  type FleetChannel,
  type FleetLogFilters,
  type FleetMessage,
} from '../fleetLogMock';
import { fetchFleetThread, searchFleetLog } from './fleetLogApi';
import { FleetLogFilterBar } from './FleetLogFilters';
import { FleetThreadView, FleetTimeline } from './FleetLogTimeline';
import { emptyFleetFilters, endpointLabel, fleetSummary, pickActiveThread, toggleChannel } from './fleetLogModel';

type Mode = 'live' | 'fixture';
const MODES = [{ key: 'live', label: 'Live' }, { key: 'fixture', label: 'Fixture' }];

function Stat({ label, value, detail }: { label: string; value: string | number; detail: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-bg-card p-4">
      <p className="font-mono text-[11px] uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold text-text-primary">{value}</p>
      <p className="mt-1 truncate text-xs text-text-secondary">{detail}</p>
    </div>
  );
}

function useFleetSearch(mode: Mode, filters: FleetLogFilters) {
  const [live, setLive] = useState<{ messages: FleetMessage[]; total: number }>({ messages: [], total: 0 });
  const [loading, setLoading] = useState(mode === 'live');
  const [error, setError] = useState('');
  useEffect(() => {
    if (mode !== 'live') return;
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(() => {
      searchFleetLog(filters, controller.signal)
        .then((result) => { setLive(result); setError(''); })
        .catch((cause) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : String(cause)); })
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mode, filters]);
  const fixture = useMemo(() => searchMockFleetMessages(filters), [filters]);
  if (mode === 'fixture') return { messages: fixture, total: fixture.length, loading: false, error: '' };
  return { ...live, loading, error };
}

function useFleetThread(mode: Mode, threadKey: string) {
  const [state, setState] = useState<{ messages: FleetMessage[]; loading: boolean; error: string }>({ messages: [], loading: false, error: '' });
  useEffect(() => {
    if (mode !== 'live' || !threadKey) return;
    const controller = new AbortController();
    setState({ messages: [], loading: true, error: '' });
    fetchFleetThread(threadKey, controller.signal)
      .then((messages) => setState({ messages, loading: false, error: '' }))
      .catch((cause) => { if (!controller.signal.aborted) setState({ messages: [], loading: false, error: cause instanceof Error ? cause.message : String(cause) }); });
    return () => controller.abort();
  }, [mode, threadKey]);
  const fixture = useMemo(() => (threadKey ? mockFleetThread(threadKey) : []), [threadKey]);
  return mode === 'fixture' ? { messages: fixture, loading: false, error: '' } : state;
}

export function FleetLogPage() {
  const [mode, setMode] = useState<Mode>('live');
  const [filters, setFilters] = useState<FleetLogFilters>(emptyFleetFilters);
  const [selectedThread, setSelectedThread] = useState('');
  const search = useFleetSearch(mode, filters);
  const activeThread = pickActiveThread(search.messages, selectedThread);
  const thread = useFleetThread(mode, activeThread);
  const summary = fleetSummary(search.messages);
  const emptyText = mode === 'live'
    ? 'No fleet_messages rows match. Nothing may be ingested yet — switch to Fixture to preview the console.'
    : 'No fixture messages match the current filters.';

  return (
    <PageShell width="wide">
      <PageHeader
        title="Fleet Log"
        subtitle="Unified oracle communications across maw, vault, webhook, discord, agent-team and git"
        actions={<Segmented label="Data source" items={MODES} value={mode} onChange={(key) => { setMode(key as Mode); setSelectedThread(''); }} />}
      />
      <section className="mb-4 grid gap-3 sm:grid-cols-3" aria-label="Fleet log summary">
        <Stat label="Messages" value={search.loading ? '…' : search.total} detail={mode === 'live' ? 'fleet_messages rows after filters' : 'fixture rows after filters'} />
        <Stat label="Threads" value={summary.threads} detail="approximate threadKey groups shown" />
        <Stat label="Channels" value={summary.channels || '—'} detail={filters.channels.length ? filters.channels.join(', ') : 'all channels'} />
      </section>
      <FleetLogFilterBar
        filters={filters}
        onChange={(updates) => setFilters((current) => ({ ...current, ...updates }))}
        onToggle={(channel: FleetChannel) => setFilters((current) => toggleChannel(current, channel))}
        onReset={() => { setFilters(emptyFleetFilters); setSelectedThread(''); }}
      />
      <p className="mb-4 break-all font-mono text-xs text-text-muted">
        {mode === 'live' ? 'GET' : 'Fixture for'} {endpointLabel(filters)}
      </p>
      {search.error && <p className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-400">{search.error}</p>}
      <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(22rem,0.7fr)] xl:items-start">
        {search.loading && !search.messages.length
          ? <div className="py-12 text-center text-sm text-text-secondary">Loading fleet log…</div>
          : <FleetTimeline messages={search.messages} activeThread={activeThread} onSelect={setSelectedThread} emptyText={emptyText} />}
        <FleetThreadView threadKey={activeThread} messages={thread.messages} loading={thread.loading} error={thread.error} />
      </div>
    </PageShell>
  );
}
