import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Segmented, UI, useT } from '@ui-oracle/shared-ui';
import { getDashboardSummary, getDashboardActivity, getDashboardGrowth } from '../../api/oracle';
import type { DashboardSummary, DashboardActivity, DashboardGrowth } from '../../api/oracle';
import { Failed } from '../Failed';
import { ActivityGrowth } from './ActivityGrowth';
import { ActivityList } from './ActivityList';
import type { Tab } from './ActivityList';

const PERIODS = ['week', 'month', 'quarter'] as const;
type Period = typeof PERIODS[number];

/**
 * The Activity content, with no page frame: the period picker, the three count cards, the daily chart and the recent
 * rows. The Activity page (/activity) and the Advanced home (/) both draw exactly this (Nat 2026-12-21: Activity is
 * the first page of Overview). State lives in the URL (?period=, ?tab=).
 */
export function ActivityBody() {
  const t = useT();
  const [searchParams, setSearchParams] = useSearchParams();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [activity, setActivity] = useState<DashboardActivity | null>(null);
  const [growth, setGrowth] = useState<DashboardGrowth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const period = (searchParams.get('period') as Period) || 'week';
  const activeTab = (searchParams.get('tab') as Tab) || 'gaps';

  // Knowledge gaps: searches with 0 results
  const gaps = (activity?.searches?.filter(s => s.results_count === 0).map(s => ({
    type: 'search' as const,
    query: s.query,
    created_at: s.created_at,
  })) || []).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  function setParam(key: string, value: string) {
    setSearchParams(prev => {
      const params = new URLSearchParams(prev);
      params.set(key, value);
      return params;
    });
  }
  const setActiveTab = (tab: Tab) => setParam('tab', tab);

  useEffect(() => {
    loadData();
  }, [period]);

  async function loadData() {
    setLoading(true);
    try {
      const days = period === 'week' ? 7 : period === 'month' ? 30 : 90;
      const [summaryData, activityData, growthData] = await Promise.all([
        getDashboardSummary(),
        getDashboardActivity(days),
        getDashboardGrowth(period),
      ]);
      setSummary(summaryData);
      setActivity(activityData);
      setGrowth(growthData);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  const avgSearchTime = activity?.searches?.length
    ? Math.round(activity.searches.reduce((sum, s) => sum + s.search_time_ms, 0) / activity.searches.length)
    : 0;

  if (loading && !summary && !error) {
    return <div data-activity className="text-text-muted">Loading activity data…</div>;
  }

  const periods = (
    <Segmented
      className="mb-6"
      label="Period"
      value={period}
      onChange={(v) => setParam('period', v)}
      items={PERIODS.map((p) => ({ key: p, label: p === 'week' ? '7 days' : p === 'month' ? '30 days' : '90 days' }))}
    />
  );
  if (error) return <div data-activity>{periods}<Failed title={t('state.loadFailed', { name: 'Activity' })} error={error} onRetry={loadData} /></div>;

  return (
    <div data-activity>
      {periods}

      {/* Summary Cards - clickable to switch tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
        <button
          type="button"
          onClick={() => setActiveTab('gaps')}
          className={`${UI.card} text-center cursor-pointer transition-all duration-200 font-[inherit] hover:border-accent hover:-translate-y-0.5 ${
            gaps.length > 0 ? '!border-[#f59e0b] !bg-[rgba(245,158,11,0.1)]' : ''
          } ${activeTab === 'gaps' ? '!border-accent shadow-[0_0_0_1px_var(--color-accent)]' : ''}`}
        >
          <div className={`text-[28px] font-bold mb-1 ${gaps.length > 0 ? 'text-[#f59e0b]' : 'text-text-primary'}`}>{gaps.length}</div>
          <div className="text-sm text-text-secondary mb-1">Knowledge Gaps</div>
          <div className="text-xs text-text-secondary">0 result queries</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('searches')}
          className={`${UI.card} text-center cursor-pointer transition-all duration-200 font-[inherit] hover:border-accent hover:-translate-y-0.5 ${
            activeTab === 'searches' ? '!border-accent shadow-[0_0_0_1px_var(--color-accent)]' : ''
          }`}
        >
          <div className="text-[28px] font-bold text-text-primary mb-1">{summary?.activity.searches_7d ?? 0}</div>
          <div className="text-sm text-text-secondary mb-1">Searches</div>
          <div className="text-xs text-text-muted">avg {avgSearchTime}ms</div>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('learnings')}
          className={`${UI.card} text-center cursor-pointer transition-all duration-200 font-[inherit] hover:border-accent hover:-translate-y-0.5 ${
            activeTab === 'learnings' ? '!border-accent shadow-[0_0_0_1px_var(--color-accent)]' : ''
          }`}
        >
          <div className="text-[28px] font-bold text-text-primary mb-1">{summary?.activity.learnings_7d ?? 0}</div>
          <div className="text-sm text-text-secondary mb-1">Learnings</div>
          <div className="text-xs text-text-muted">this period</div>
        </button>
      </div>

      <ActivityGrowth growth={growth} />

      <ActivityList activity={activity} gaps={gaps} activeTab={activeTab} setActiveTab={setActiveTab} loading={loading} onRefresh={loadData} />
    </div>
  );
}
