import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppLink as Link, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { fetchMemoryRecall, fetchMemoryStats } from '../../api/memory';
import type { RankedMemory } from './memoryModel';
import type { MemoryStatsResponse } from './memoryStats';
import { MemoryDashboardContent, type LoadState } from './MemoryDashboardContent';
import { MemoryHealthSection } from './MemoryHealthSection';
import { MemoryStatsPanel } from './MemoryStatsPanel';
import { buttonClass, ghostButtonClass, inputClass } from './ui';

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * /memory — the hand-written memory tier (oracle_memories): provenance, confidence, retrieval heat
 * and valid-time. Separate from the indexed document corpus; these counts do not track it (#2859).
 */
export function MemoryDashboard() {
  const [query, setQuery] = useState('');
  const [asOf, setAsOf] = useState('');
  const [items, setItems] = useState<RankedMemory[]>([]);
  const [total, setTotal] = useState(0);
  const [responseAsOf, setResponseAsOf] = useState<string | undefined>();
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState('');
  const [filtered, setFiltered] = useState(false);
  const [stats, setStats] = useState<MemoryStatsResponse | null>(null);
  const [statsError, setStatsError] = useState('');

  const load = useCallback(async (q: string, at: string) => {
    setState('loading');
    setError('');
    try {
      const response = await fetchMemoryRecall({ q, asOf: at, limit: 50 });
      setItems(response.items);
      setTotal(response.total);
      setResponseAsOf(response.asOf || at || undefined);
      setFiltered(Boolean(q.trim() || at.trim()));
      setState('ready');
    } catch (err) {
      setItems([]);
      setTotal(0);
      setError(message(err));
      setState('error');
    }
    fetchMemoryStats().then((next) => { setStats(next); setStatsError(''); }).catch((err) => setStatsError(message(err)));
  }, []);

  useEffect(() => { void load('', ''); }, [load]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void load(query, asOf);
  }

  return (
    <PageShell width="wide">
      <PageHeader
        title="Memory"
        subtitle="The hand-written memory tier — separate from the document corpus; these counts do not track it."
        actions={<Link to="/memory/consolidation" className={ghostButtonClass}>Consolidation queue</Link>}
      />
      <div className="grid min-w-0 gap-6">
        <form aria-label="Memory dashboard filters" className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_14rem_auto]" onSubmit={submit}>
          <input aria-label="Memory dashboard query" className={inputClass} value={query} type="search"
            onChange={(event) => setQuery(event.currentTarget.value)} placeholder="Filter memories by source, title, tag…" />
          <input aria-label="Valid-time snapshot" className={`${inputClass} [color-scheme:dark]`} value={asOf} type="datetime-local"
            onChange={(event) => setAsOf(event.currentTarget.value)} />
          <button className={buttonClass} disabled={state === 'loading'} type="submit">{state === 'loading' ? 'Loading…' : 'Refresh'}</button>
        </form>
        <MemoryStatsPanel stats={stats} error={statsError || undefined} />
        <MemoryDashboardContent items={items} total={total} asOf={responseAsOf} state={state} error={error} filtered={filtered} />
        <div className="border-t border-white/[0.06] pt-6">
          <MemoryHealthSection />
        </div>
      </div>
    </PageShell>
  );
}

export default MemoryDashboard;
