import { useState, useEffect } from 'react';
import { PageShell, PageHeader } from '@ui-oracle/shared-ui';
import { getStats } from '../api/oracle';
import type { Stats } from '../api/oracle';
import { CountCard, filesOf } from '../components/overview/CountCard';
import { RuntimeStrip } from '../components/overview/RuntimeStrip';
import { WisdomCard } from '../components/overview/WisdomCard';

/**
 * Summary: the knowledge base at a glance, then the server live, then one piece of Oracle Wisdom. Each part loads
 * on its own: the count cards no longer wait for reflect() (about 1.1 s), which kept the whole page on "Loading..."
 * (2026-12-08, Paper "L3 Summary · live runtime strip").
 */
export function Overview() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    try {
      setConnectionError(null);
      const statsData = await getStats();
      // Verify we got valid data (not empty/error response)
      if (!statsData || (statsData.total === 0 && !statsData.by_type)) {
        setConnectionError('Backend returned empty data. Server may need restarting.');
      }
      setStats(statsData);
    } catch (e) {
      console.error('Failed to load stats:', e);
      setConnectionError('Cannot connect to Oracle backend. Run: bun run server');
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <div className="text-center text-text-muted py-16">Loading...</div>;
  }

  return (
    <PageShell width="wide">
      <PageHeader title="Oracle Overview" subtitle="Your knowledge base at a glance" />

      {connectionError && (
        <div className="bg-[rgba(239,68,68,0.1)] border border-[rgba(239,68,68,0.3)] rounded-lg p-4 mb-6 text-[#ef4444]">
          <strong>Connection Error:</strong> {connectionError}
          <br />
          <code className="text-xs opacity-80">
            bun run server
          </code>
        </div>
      )}

      {/* Order (Nat, 2026-12-20): Oracle Wisdom top most, then the server live and the counts, quick actions last */}
      <WisdomCard />

      {/* Live, then the counts (Nat, 2026-12-08) */}
      <RuntimeStrip />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mb-8">
        <CountCard label="Documents" chunks={stats?.total || 0} files={filesOf(stats?.by_type_files)} />
        <CountCard label="Learnings" chunks={stats?.by_type?.learning || 0} files={filesOf(stats?.by_type_files, ['learning'])} />
        <CountCard label="Retros" chunks={stats?.by_type?.retro || 0} files={filesOf(stats?.by_type_files, ['retro'])} />
        <CountCard label="Principles" chunks={stats?.by_type?.principle || 0} files={filesOf(stats?.by_type_files, ['principle'])} />
        <div className="bg-bg-card border border-border rounded-xl p-4 md:p-6 text-center">
          <div className={`text-[32px] font-bold mb-1 ${stats?.is_stale ? 'text-accent' : 'text-success'}`}>
            {stats?.is_stale ? 'Stale' : 'Healthy'}
          </div>
          <div className="text-xs uppercase text-text-muted tracking-wide">Status</div>
        </div>
        {stats?.vector && (
          <div className="bg-bg-card border border-border rounded-xl p-4 md:p-6 text-center">
            <div className={`text-[32px] font-bold mb-1 ${stats.vector.enabled ? 'text-success' : 'text-accent'}`}>
              {stats.vector.count.toLocaleString()}
            </div>
            <div className="text-xs uppercase text-text-muted tracking-wide">Embeddings</div>
          </div>
        )}
      </div>

      {/* Quick actions at the bottom again (Nat, 2026-12-20: "bring back bottom") */}
      <div>
        <h2 className="text-sm uppercase text-text-muted mb-4 tracking-wide">Quick Actions</h2>
        <div className="grid grid-cols-2 max-md:grid-cols-1 gap-4">
          <a href="/search" className="bg-bg-card border border-border rounded-xl p-6 flex flex-col gap-2 transition-all duration-200 no-underline hover:border-accent hover:-translate-y-0.5">
            <span className="text-[28px]">🔍</span>
            <span className="text-lg font-semibold text-text-primary">Search</span>
            <span className="text-sm text-text-secondary">Find patterns and learnings</span>
          </a>
          <a href="/map" className="bg-bg-card border border-border rounded-xl p-6 flex flex-col gap-2 transition-all duration-200 no-underline hover:border-accent hover:-translate-y-0.5">
            <span className="text-[28px]">🗺️</span>
            <span className="text-lg font-semibold text-text-primary">Memory</span>
            <span className="text-sm text-text-secondary">Visualize knowledge</span>
          </a>
          <a href="/playground" className="bg-bg-card border border-border rounded-xl p-6 flex flex-col gap-2 transition-all duration-200 no-underline hover:border-accent hover:-translate-y-0.5">
            <span className="text-[28px]">🧪</span>
            <span className="text-lg font-semibold text-text-primary">Playground</span>
            <span className="text-sm text-text-secondary">Compare search modes</span>
          </a>
        </div>
      </div>
    </PageShell>
  );
}
