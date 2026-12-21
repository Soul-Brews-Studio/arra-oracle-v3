import { useNavTo, UI } from '@ui-oracle/shared-ui';
import type { TraceDetail } from '../../api/traces';
import { getDocDisplayInfo } from '../../utils/docDisplay';
import { DigPoints } from './TraceFound';

/** ⏮ ← 1 2 3 → ⏭ over the linked chain when there is one, else over the family chain. */
export function ChainPager({ linkedChain, chainPosition, familyChain, familyPosition }: {
  linkedChain: TraceDetail[]; chainPosition: number; familyChain: TraceDetail[]; familyPosition: number;
}) {
  const navigate = useNavTo();
  // Use linked chain if available, otherwise use family chain
  const chain = linkedChain.length > 1 ? linkedChain : familyChain;
  const position = linkedChain.length > 1 ? chainPosition : familyPosition;

  if (chain.length <= 1) return null;

  return (
    <>
      {position > 0 ? (
        <button
          onClick={() => navigate(`/traces/${chain[0].traceId}`)}
          className={UI.btn}
          title="First"
        >
          ⏮
        </button>
      ) : (
        <span className="text-text-muted py-1.5 px-3 text-[13px] opacity-50">⏮</span>
      )}
      {position > 0 ? (
        <button
          onClick={() => navigate(`/traces/${chain[position - 1].traceId}`)}
          className={UI.btn}
          title="Previous"
        >
          ←
        </button>
      ) : (
        <span className="text-text-muted py-1.5 px-3 text-[13px] opacity-50">←</span>
      )}
      <div className="flex gap-1">
        {chain.map((trace, i) => (
          <button
            key={trace.traceId}
            onClick={() => navigate(`/traces/${trace.traceId}`)}
            className={`w-7 h-7 rounded-md border text-[13px] font-medium cursor-pointer transition-all duration-200 ${
              i === position
                ? 'bg-accent border-accent text-white cursor-default'
                : 'bg-transparent border-border text-text-secondary hover:border-accent hover:text-accent'
            }`}
            title={trace.query}
          >
            {i + 1}
          </button>
        ))}
      </div>
      {position < chain.length - 1 ? (
        <button
          onClick={() => navigate(`/traces/${chain[position + 1].traceId}`)}
          className={UI.btn}
          title="Next"
        >
          →
        </button>
      ) : (
        <span className="text-text-muted py-1.5 px-3 text-[13px] opacity-50">→</span>
      )}
      {position < chain.length - 1 ? (
        <button
          onClick={() => navigate(`/traces/${chain[chain.length - 1].traceId}`)}
          className={UI.btn}
          title="Last"
        >
          ⏭
        </button>
      ) : (
        <span className="text-text-muted py-1.5 px-3 text-[13px] opacity-50">⏭</span>
      )}
    </>
  );
}

/** Linked Traces - Full Content */
export function LinkedTraces({ current, linkedChain }: { current: TraceDetail; linkedChain: TraceDetail[] }) {
  const navigate = useNavTo();
  return (
    <>
      {linkedChain.filter(trace => trace.traceId !== current.traceId).map((trace) => (
        <div key={trace.traceId} className="mt-12 pt-8 border-t-2 border-t-accent">
          <div className="mb-6">
            <button
              className="bg-none border-none p-0 text-xs font-semibold text-accent uppercase tracking-wider cursor-pointer transition-opacity duration-200 hover:opacity-70 hover:underline mb-2 block"
              onClick={() => navigate(`/traces/${trace.traceId}`)}
            >
              {trace.traceId === current.prevTraceId ? '← Previous' : 'Next →'}
            </button>
            <h2 className="text-[22px] font-semibold text-text-primary mb-3 leading-snug">"{trace.query}"</h2>
            <div className="flex items-center gap-3 flex-wrap">
              <span className="text-xs text-text-muted bg-bg-card py-1 px-2.5 rounded">{trace.queryType}</span>
              {(() => {
                const ltInfo = getDocDisplayInfo('', trace.project);
                return ltInfo.projectVaultUrl ? (
                  <a
                    href={ltInfo.projectVaultUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-text-secondary font-mono py-1 px-2.5 rounded no-underline transition-all duration-200 hover:text-accent"
                    style={{ background: 'rgba(167, 139, 250, 0.1)' }}
                  >
                    🔗 {ltInfo.projectDisplay}
                  </a>
                ) : (
                  <span className="text-[11px] font-medium py-0.5 px-2 rounded" style={{ background: 'rgba(251, 191, 36, 0.1)', color: '#fbbf24' }}>✦ universal</span>
                );
              })()}
              <span className="text-xs text-text-muted">
                {new Date(trace.createdAt).toLocaleString()}
              </span>
            </div>
          </div>

          <DigPoints trace={trace} isLinked />
        </div>
      ))}
    </>
  );
}
