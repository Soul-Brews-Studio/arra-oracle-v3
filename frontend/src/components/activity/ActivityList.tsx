import { EmptyState, UI, AppLink as Link } from '@ui-oracle/shared-ui';
import type { DashboardActivity } from '../../api/oracle';
import { formatTimeAgo } from './format';

export const TABS = ['gaps', 'searches', 'learnings'] as const;
export type Tab = typeof TABS[number];
export interface Gap { type: 'search'; query: string; created_at: string }

interface Props { activity: DashboardActivity | null; gaps: Gap[]; activeTab: Tab; setActiveTab: (tab: Tab) => void; loading: boolean; onRefresh: () => void }

/** The Recent Activity card: the Knowledge Gaps, Searches and Learnings tabs and the rows of the one picked. */
export function ActivityList({ activity, gaps, activeTab, setActiveTab, loading, onRefresh }: Props) {
  return (
    <div className={`${UI.card}`}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-text-primary">Recent Activity</h2>
        <button
          type="button"
          onClick={onRefresh}
          className={`${UI.btnGhost} btn-square text-lg ${loading ? 'animate-spin' : ''}`}
          disabled={loading}
          title="Refresh data"
        >
          ↻
        </button>
      </div>

      <div className="flex gap-1 mb-4 border-b border-border pb-4 max-md:overflow-x-auto">
        {TABS.map(tab => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`bg-transparent border-none text-text-secondary px-4 py-2 rounded-lg cursor-pointer text-sm transition-all duration-200 flex items-center gap-2 hover:bg-[rgba(167,139,250,0.1)] hover:text-text-primary ${
              activeTab === tab ? '!bg-[rgba(167,139,250,0.2)] !text-accent font-medium' : ''
            } ${tab === 'gaps' && gaps.length > 0 ? '!text-[#f59e0b]' : ''}`}
          >
            {tab === 'gaps' ? 'Knowledge Gaps' : tab.charAt(0).toUpperCase() + tab.slice(1)}
            <span
              className={`px-2 py-0.5 rounded-[10px] text-xs ${
                activeTab === tab ? 'bg-accent text-bg-primary' : 'bg-border'
              } ${tab === 'gaps' && gaps.length > 0 && activeTab !== tab ? '!bg-[#f59e0b] !text-bg-primary' : ''}`}
            >
              {tab === 'gaps' ? gaps.length :
               tab === 'searches' ? activity?.searches?.length ?? 0 :
               activity?.learnings?.length ?? 0}
            </span>
          </button>
        ))}
      </div>

      <div className="flex flex-col">
        {/* Knowledge Gaps Tab */}
        {activeTab === 'gaps' && gaps.map((g, i) => (
          <div
            key={i}
            className="flex items-start gap-3 p-4 my-1 bg-[rgba(245,158,11,0.05)] rounded-lg border border-[rgba(245,158,11,0.2)]"
          >
            <div className="text-xl shrink-0 w-8 h-8 flex items-center justify-center bg-[rgba(245,158,11,0.2)] rounded-lg">🔍</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm text-text-primary mb-1 overflow-hidden text-ellipsis whitespace-nowrap">"{g.query}"</div>
              <div className="text-xs text-text-muted">
                No results found
              </div>
            </div>
            <div className="flex gap-2 items-center shrink-0">
              <Link
                to={`/search?q=${encodeURIComponent(g.query)}`}
                className="bg-bg-card border border-border text-text-secondary px-2.5 py-1.5 rounded-md cursor-pointer text-sm no-underline transition-all duration-200 hover:border-accent hover:text-text-primary"
                title="Search again"
              >
                🔄
              </Link>
              <button
                type="button"
                className={UI.btnXs}
                onClick={() => {
                  const event = new CustomEvent('quicklearn:open', { detail: { query: g.query } });
                  window.dispatchEvent(event);
                }}
                title="Add knowledge about this topic"
              >
                ➕ Learn
              </button>
            </div>
          </div>
        ))}
        {activeTab === 'gaps' && gaps.length === 0 && (
          <EmptyState title="No knowledge gaps! All searches found results." className="border-0 bg-transparent" />
        )}

        {/* Searches Tab */}
        {activeTab === 'searches' && activity?.searches?.map((s, i) => (
          <Link
            key={i}
            to={`/search?q=${encodeURIComponent(s.query)}`}
            className={`flex items-start gap-3 py-4 border-b border-border last:border-b-0 no-underline cursor-pointer transition-colors duration-200 hover:bg-[rgba(167,139,250,0.1)] hover:rounded-lg hover:mx-[-8px] hover:px-2 ${
              s.results_count === 0 ? '!bg-[rgba(245,158,11,0.05)] !rounded-lg !my-1 !p-4 !border !border-[rgba(245,158,11,0.2)]' : ''
            }`}
          >
            <div className={`text-xl shrink-0 w-8 h-8 flex items-center justify-center rounded-lg ${
              s.results_count === 0 ? 'bg-[rgba(245,158,11,0.2)]' : 'bg-[rgba(167,139,250,0.1)]'
            }`}>🔍</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm text-text-primary mb-1 overflow-hidden text-ellipsis whitespace-nowrap">"{s.query}"</div>
              <div className="text-xs text-text-muted">
                {s.results_count === 0 ? (
                  <span className="text-[#f59e0b] font-medium">No results</span>
                ) : (
                  <>{s.results_count} results</>
                )} &middot; {s.search_time_ms}ms &middot; {s.type}
              </div>
            </div>
            <div className="text-xs text-text-muted shrink-0">{formatTimeAgo(s.created_at)}</div>
          </Link>
        ))}

        {/* Learnings Tab */}
        {activeTab === 'learnings' && activity?.learnings?.map((l, i) => (
          <div key={i} className="flex items-start gap-3 py-4 border-b border-border last:border-b-0">
            <div className="text-xl shrink-0 w-8 h-8 flex items-center justify-center bg-[rgba(167,139,250,0.1)] rounded-lg">📚</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm text-text-primary mb-1 overflow-hidden text-ellipsis whitespace-nowrap">{l.pattern_preview}</div>
              <div className="text-xs text-text-muted">
                {l.concepts.join(', ') || 'No concepts'} &middot; {l.source}
              </div>
            </div>
            <div className="text-xs text-text-muted shrink-0">{formatTimeAgo(l.created_at)}</div>
          </div>
        ))}

        {/* Empty States */}
        {activeTab === 'searches' && !activity?.searches?.length && (
          <EmptyState title="No searches in this period" className="border-0 bg-transparent" />
        )}
        {activeTab === 'learnings' && !activity?.learnings?.length && (
          <EmptyState title="No learnings added in this period" className="border-0 bg-transparent" />
        )}
      </div>
    </div>
  );
}
