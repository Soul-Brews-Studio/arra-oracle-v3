import { UI } from '@ui-oracle/shared-ui';
import { topSummary, type MinuteGroup } from './auditMinutes';
import { OP_TONE } from './auditView';

/** Sub-header over one minute's rows: 23:38, 26 requests, who split, and what was written (top 3 by count). */
export function MinuteHeader({ group }: { group: MinuteGroup }) {
  const { shown, more } = topSummary(group.summary);
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/40 bg-white/[0.03] px-5 py-1.5" data-audit-minute={group.key}>
      <span className="w-[72px] shrink-0 font-mono text-[13px] font-semibold text-text-primary">{group.label}</span>
      <span className="text-[13px] text-text-secondary">{group.count} {group.count === 1 ? 'request' : 'requests'}</span>
      {Object.entries(group.who).map(([w, n]) => <span key={w} className={`${UI.badge} font-mono`}>{w} {n}</span>)}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        {shown.map((s) => (
          <span key={`${s.op} ${s.table}`} className="whitespace-nowrap">
            <span className={`text-[13px] font-semibold ${OP_TONE[s.op] ?? 'text-text-secondary'}`}>{s.op}</span>{' '}
            <span className="font-mono text-[13px] text-text-primary">{s.table}</span>
            <span className="text-xs text-text-muted"> ×{s.count}{s.rows > s.count ? ` · ${s.rows} rows` : ''}</span>
          </span>
        ))}
        {more > 0 && <span className="text-xs text-text-muted">+{more} more</span>}
      </span>
    </div>
  );
}
