import { useNavTo, ZEBRA_ROW } from '@ui-oracle/shared-ui';
import type { TraceSummary } from '../../api/traces';
import { getDigPointsPreview } from './traceModel';

export function StatusBadge({ status, hasAwakening }: { status: string; hasAwakening: boolean }) {
  if (hasAwakening) return (
    <span className="text-[11px] px-2.5 py-1 rounded-xl uppercase font-semibold tracking-wide" style={{ background: 'rgba(251, 191, 36, 0.2)', color: '#fbbf24' }}>awakened</span>
  );
  switch (status) {
    case 'distilled': return (
      <span className="text-[11px] px-2.5 py-1 rounded-xl uppercase font-semibold tracking-wide" style={{ background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80' }}>distilled</span>
    );
    case 'reviewed': return (
      <span className="text-[11px] px-2.5 py-1 rounded-xl uppercase font-semibold tracking-wide" style={{ background: 'rgba(59, 130, 246, 0.2)', color: '#60a5fa' }}>reviewed</span>
    );
    default: return (
      <span className="text-[11px] px-2.5 py-1 rounded-xl uppercase font-semibold tracking-wide" style={{ background: 'rgba(100, 100, 100, 0.2)', color: '#8c8c8c' }}>raw</span>
    );
  }
}

function hhmm(createdAt: number) {
  return new Date(createdAt).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit'
  });
}

/** A root trace with the children dug from it. */
export function TraceTreeRow({ root, childTraces }: { root: TraceSummary; childTraces: TraceSummary[] }) {
  const navigate = useNavTo();
  return (
    // the list row is a trace with its children; on a zebra row the parent's fill steps aside for the row's tone
    <div className={`group flex flex-col rounded-xl ${ZEBRA_ROW}`}>
      {/* Parent trace */}
      <div
        className="bg-bg-card group-even:bg-transparent border border-border rounded-xl py-5 px-6 cursor-pointer transition-all duration-200 hover:border-accent hover:bg-[rgba(167,139,250,0.05)]"
        onClick={() => navigate(`/traces/${root.traceId}`)}
      >
        <div className="flex items-center justify-between gap-4 mb-3">
          <span className="text-base text-text-primary font-medium">"{root.query}"</span>
          <StatusBadge status={root.status} hasAwakening={root.hasAwakening} />
        </div>
        <div className="text-sm text-text-secondary mb-3">
          {getDigPointsPreview(root)}
        </div>
        <div className="flex items-center gap-4 text-xs text-text-muted">
          <code className="text-[11px] text-text-muted py-0.5 px-1.5 rounded" style={{ background: 'rgba(255, 255, 255, 0.05)' }}>{root.traceId.slice(0, 8)}</code>
          {(root.prevTraceId || root.nextTraceId) && (
            <span className="text-[11px] text-accent py-0.5 px-2 rounded" style={{ background: 'rgba(167, 139, 250, 0.1)' }}>
              {root.prevTraceId && '←'}
              {root.prevTraceId && root.nextTraceId ? ' linked ' : root.prevTraceId ? ' first' : ''}
              {root.nextTraceId && '→'}
              {!root.nextTraceId && root.prevTraceId && ' last'}
            </span>
          )}
          <span className="text-text-muted">
            {hhmm(root.createdAt)}
          </span>
        </div>
      </div>
      {/* Children traces */}
      {childTraces.length > 0 && (
        <div className="ml-6 pl-4 border-l-2 border-l-border flex flex-col gap-3 -mt-1 pt-3">
          {childTraces.map(child => (
            <div
              key={child.traceId}
              className="bg-[rgba(0,0,0,0.2)] border border-[rgba(255,255,255,0.05)] rounded-xl py-5 px-6 cursor-pointer transition-all duration-200 hover:border-accent hover:bg-[rgba(167,139,250,0.05)]"
              onClick={() => navigate(`/traces/${child.traceId}`)}
            >
              <div className="flex items-center justify-between gap-4 mb-3">
                <div>
                  <span className="text-accent mr-2 font-semibold">↳</span>
                  <span className="text-base text-text-primary font-medium">"{child.query}"</span>
                </div>
                <StatusBadge status={child.status} hasAwakening={child.hasAwakening} />
              </div>
              <div className="text-sm text-text-secondary mb-3">
                {getDigPointsPreview(child)}
              </div>
              <div className="flex items-center gap-4 text-xs text-text-muted">
                <code className="text-[11px] text-text-muted py-0.5 px-1.5 rounded" style={{ background: 'rgba(255, 255, 255, 0.05)' }}>{child.traceId.slice(0, 8)}</code>
                <span className="py-0.5 px-2 rounded text-accent" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>depth {child.depth}</span>
                {(child.prevTraceId || child.nextTraceId) && (
                  <span className="text-[11px] text-accent py-0.5 px-2 rounded" style={{ background: 'rgba(167, 139, 250, 0.1)' }}>
                    {child.prevTraceId && '←'}
                    {child.nextTraceId && '→'}
                    {!child.nextTraceId && child.prevTraceId && ' last'}
                  </span>
                )}
                <span className="text-text-muted">
                  {hhmm(child.createdAt)}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** A child whose parent is in another day's group. */
export function OrphanRow({ orphan }: { orphan: TraceSummary }) {
  const navigate = useNavTo();
  return (
    <div
      className="bg-[rgba(0,0,0,0.2)] border border-[rgba(255,255,255,0.05)] rounded-xl py-5 px-6 cursor-pointer transition-all duration-200 hover:border-accent hover:bg-[rgba(167,139,250,0.05)]"
      onClick={() => navigate(`/traces/${orphan.traceId}`)}
    >
      <div className="flex items-center justify-between gap-4 mb-3">
        <div>
          <span className="text-accent mr-2 font-semibold">↳</span>
          <span className="text-base text-text-primary font-medium">"{orphan.query}"</span>
        </div>
        <StatusBadge status={orphan.status} hasAwakening={orphan.hasAwakening} />
      </div>
      <div className="text-sm text-text-secondary mb-3">
        {getDigPointsPreview(orphan)}
      </div>
      <div className="flex items-center gap-4 text-xs text-text-muted">
        <span className="py-0.5 px-2 rounded text-accent" style={{ background: 'rgba(167, 139, 250, 0.15)' }}>depth {orphan.depth}</span>
        <span className="text-text-muted">
          {hhmm(orphan.createdAt)}
        </span>
      </div>
    </div>
  );
}
