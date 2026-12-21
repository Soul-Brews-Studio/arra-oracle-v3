import { useState, useEffect } from 'react';
import { useNavTo, UI } from '@ui-oracle/shared-ui';
import { SidebarLayout, TOOLS_NAV } from '../../components/SidebarLayout';
import { getDocDisplayInfo } from '../../utils/docDisplay';
import { fetchFamilyChain, fetchLinkedChain, fetchTrace, type TraceDetail as TraceData } from '../../api/traces';
import { TRACE_FILTERS } from './traceModel';
import { StatusBadge } from './TraceRow';
import { DigPoints } from './TraceFound';
import { Awakening } from './TraceDecision';
import { ChainPager, LinkedTraces } from './TraceChain';
import { tracesHeader } from './TraceList';
import { TracesLoading } from './TraceStates';

export function TraceDetail({ id }: { id: string }) {
  const navigate = useNavTo();
  const [selectedTrace, setSelectedTrace] = useState<TraceData | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [linkedChain, setLinkedChain] = useState<TraceData[]>([]);
  const [chainPosition, setChainPosition] = useState(0);
  const [familyChain, setFamilyChain] = useState<TraceData[]>([]);
  const [familyPosition, setFamilyPosition] = useState(0);

  useEffect(() => {
    loadTraceDetail(id);
    // Only reload linked chain if this trace isn't already in current chain
    const inCurrentChain = linkedChain.some(t => t.traceId === id);
    if (!inCurrentChain) {
      loadLinkedChain(id);
    } else {
      // Update position within existing chain
      const newPosition = linkedChain.findIndex(t => t.traceId === id);
      if (newPosition !== -1) setChainPosition(newPosition);
    }
    // Check family chain too
    const inFamilyChain = familyChain.some(t => t.traceId === id);
    if (!inFamilyChain) {
      loadFamilyChain(id);
    } else {
      const newFamilyPos = familyChain.findIndex(t => t.traceId === id);
      if (newFamilyPos !== -1) setFamilyPosition(newFamilyPos);
    }
  }, [id, statusFilter]);

  async function loadTraceDetail(traceId: string) {
    try {
      const data = await fetchTrace(traceId);
      if (!data) {
        navigate('/traces');
        return;
      }
      setSelectedTrace(data);
    } catch (err) {
      console.error('Failed to load trace detail:', err);
      navigate('/traces');
    }
  }

  async function loadLinkedChain(traceId: string) {
    try {
      const data = await fetchLinkedChain(traceId);
      if (data) {
        setLinkedChain(data.chain);
        setChainPosition(data.position);
      }
    } catch (err) {
      console.error('Failed to load linked chain:', err);
      setLinkedChain([]);
    }
  }

  async function loadFamilyChain(traceId: string) {
    try {
      const data = await fetchFamilyChain(traceId);
      if (!data) return;
      setFamilyChain(data.family);
      setFamilyPosition(data.position);
    } catch (err) {
      console.error('Failed to load family chain:', err);
      setFamilyChain([]);
    }
  }

  // Until the trace is in, the page looks as the list does while it loads.
  if (!selectedTrace) {
    return (
      <SidebarLayout filters={TRACE_FILTERS} filterTitle="Filter by Status" activeType={statusFilter} onTypeChange={setStatusFilter}>
        {tracesHeader()}
        <TracesLoading />
      </SidebarLayout>
    );
  }

  const t = selectedTrace;
  const totalDigPoints = t.fileCount + t.commitCount + t.issueCount +
    t.foundRetrospectives.length + t.foundLearnings.length;

  return (
    <SidebarLayout
      navItems={TOOLS_NAV}
      navTitle="Tools"
      filters={TRACE_FILTERS}
      filterTitle="Filter by Status"
      activeType={statusFilter}
      onTypeChange={setStatusFilter}
    >
      <div className="flex justify-between items-center mb-8">
        <button
          onClick={() => navigate('/traces')}
          className={UI.btnGhost}
        >
          ← Back to Traces
        </button>
        <div className="flex items-center gap-2">
          <ChainPager linkedChain={linkedChain} chainPosition={chainPosition} familyChain={familyChain} familyPosition={familyPosition} />
        </div>
      </div>

      <div className="mb-8 pb-6 border-b border-border">
        <h1 className="text-[28px] font-semibold text-text-primary mb-4 leading-snug">"{t.query}"</h1>
        <div className="flex items-center gap-4 flex-wrap">
          <StatusBadge status={t.status} hasAwakening={!!t.awakening} />
          <span className="text-xs text-text-muted bg-bg-card py-1 px-2.5 rounded">{t.queryType}</span>
          {(() => {
            const tInfo = getDocDisplayInfo('', t.project);
            return tInfo.projectVaultUrl ? (
              <a
                href={tInfo.projectVaultUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-text-secondary font-mono py-1 px-2.5 rounded no-underline transition-all duration-200 hover:text-accent"
                style={{ background: 'rgba(167, 139, 250, 0.1)' }}
                onClick={e => e.stopPropagation()}
              >
                🔗 {tInfo.projectDisplay}
              </a>
            ) : (
              <span className="text-[11px] font-medium py-0.5 px-2 rounded" style={{ background: 'rgba(251, 191, 36, 0.1)', color: '#fbbf24' }}>✦ universal</span>
            );
          })()}
          <span className="text-xs text-text-muted">
            {new Date(t.createdAt).toLocaleString()}
          </span>
        </div>
      </div>

      {t.awakening && <Awakening text={t.awakening} />}

      <div className="flex items-center gap-4 text-sm text-text-secondary mb-8">
        <span>{totalDigPoints} dig points found</span>
        {t.depth > 0 && (
          <span className="py-0.5 px-2 rounded text-accent" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>depth: {t.depth}</span>
        )}
      </div>

      <DigPoints trace={t} />

      {totalDigPoints === 0 && (
        <div className="text-center p-12 text-text-muted bg-bg-card border border-border rounded-xl">
          No dig points recorded for this trace.
        </div>
      )}

      <LinkedTraces current={t} linkedChain={linkedChain} />

    </SidebarLayout>
  );
}
