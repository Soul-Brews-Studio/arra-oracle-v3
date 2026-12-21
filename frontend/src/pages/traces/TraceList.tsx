import { useState, useEffect } from 'react';
import { PageHeader } from '@ui-oracle/shared-ui';
import { SidebarLayout } from '../../components/SidebarLayout';
import { fetchTraces, type TraceSummary } from '../../api/traces';
import { TRACE_FILTERS, groupByDate } from './traceModel';
import { OrphanRow, TraceTreeRow } from './TraceRow';
import { TracesEmpty, TracesLoading } from './TraceStates';

/** The list's title block: a PageHeader element itself (not a component around one), so SidebarLayout lifts it above the pills. */
export function tracesHeader() {
  return (
    <PageHeader
      title="Discovery Traces"
      subtitle={<>Your discovery journeys — what you searched and found
        <span className="block mt-2 italic text-accent text-sm">"Trace → Dig → Distill → Awakening"</span></>}
    />
  );
}

export function TraceList() {
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    loadTraces();
  }, [statusFilter]);

  async function loadTraces() {
    setLoading(true);
    try {
      const data = await fetchTraces(statusFilter);
      setTraces(data.traces);
      setTotal(data.total);
    } catch (err) {
      console.error('Failed to load traces:', err);
    } finally {
      setLoading(false);
    }
  }

  const grouped = groupByDate(traces);

  return (
    <SidebarLayout
      filters={TRACE_FILTERS}
      filterTitle="Filter by Status"
      activeType={statusFilter}
      onTypeChange={setStatusFilter}
    >
      {tracesHeader()}

      {loading ? (
        <TracesLoading />
      ) : traces.length === 0 ? (
        <TracesEmpty />
      ) : (
        <>
          <div className="text-text-muted text-sm mb-8 pb-4 border-b border-border">
            <span>{total} trace{total !== 1 ? 's' : ''} logged</span>
          </div>

          <div className="flex flex-col gap-10">
            {Object.entries(grouped).map(([date, items]) => {
              // Separate root traces and children
              const roots = items.filter(t => t.depth === 0 || !t.parentTraceId);
              const children = items.filter(t => t.depth > 0 && t.parentTraceId);

              // Build tree: each root with its children
              const tree = roots.map(root => ({
                root,
                children: children.filter(c => c.parentTraceId === root.traceId)
              }));

              // Add orphan children (parent not in this date group)
              const assignedChildren = new Set(tree.flatMap(t => t.children.map(c => c.traceId)));
              const orphans = children.filter(c => !assignedChildren.has(c.traceId));

              return (
                <div key={date} className="flex flex-col gap-5">
                  <h2 className="text-sm font-semibold text-accent uppercase tracking-wide">{date}</h2>
                  <div className="flex flex-col gap-4">
                    {tree.map(({ root, children }) => (
                      <TraceTreeRow key={root.traceId} root={root} childTraces={children} />
                    ))}
                    {/* Orphan children (parent in different date) */}
                    {orphans.map(orphan => (
                      <OrphanRow key={orphan.traceId} orphan={orphan} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </SidebarLayout>
  );
}
