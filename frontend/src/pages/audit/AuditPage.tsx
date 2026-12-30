import { Fragment, useCallback, useEffect, useState } from 'react';
import { EmptyState, PageHeader, PageShell, Segmented, UI } from '@ui-oracle/shared-ui';
import { getAudit } from '../../api/ops';
import { dayOf, foldBookkeeping, OP_TONE, timeOf, writeText, type AuditEntry } from './auditView';
import { groupByMinute, secondsOf } from './auditMinutes';
import { MinuteHeader } from './MinuteHeader';

const WHO = [{ key: '', label: 'All' }, { key: 'http', label: 'http' }, { key: 'mcp', label: 'mcp' }, { key: 'system', label: 'system' }];
const lane = 'flex min-h-11 items-center gap-4 border-b border-border/40 px-5 py-2.5 last:border-b-0';

/**
 * Settings > Audit log (Nat 2026-12-07: "wtf of audit log? any ui?"; Paper "L4 Audit log"). What each HTTP and
 * MCP request wrote, newest first: verbs, tables and row counts, never values (the log stores statements with ?).
 * What a search writes about itself folds into one line unless Search bookkeeping is on.
 */
export function AuditPage() {
  const [who, setWho] = useState('');
  const [showBook, setShowBook] = useState(false);
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (before: number | null, reset: boolean) => {
    setBusy(true);
    try {
      const page = await getAudit({ before, who });
      setEntries((old) => (reset ? page.entries : [...old, ...page.entries]));
      setNext(page.next); setError('');
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }, [who]);
  useEffect(() => { void load(null, true); }, [load]);

  const groups = groupByMinute(foldBookkeeping(entries, showBook));
  let day = '';
  return (
    <PageShell width="wide">
      <PageHeader title="Audit log" subtitle="What each HTTP and MCP request wrote, newest first. Read-only." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented label="Who wrote" items={WHO} value={who} onChange={setWho} />
        <label className="flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-[13px] text-text-secondary">
          <input type="checkbox" className={UI.toggle} checked={showBook} onChange={(e) => setShowBook(e.target.checked)} />
          Search bookkeeping
        </label>
        <span className="ml-auto font-mono text-xs text-text-muted">{entries.length.toLocaleString()} requests</span>
      </div>
      {error && <div className="mb-4 rounded-lg border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-300">Could not read the audit log: {error}</div>}
      {!busy && !error && entries.length === 0 && <EmptyState title={who ? `No writes by ${who} in the log.` : 'Nothing written over HTTP or MCP yet.'} />}
      {groups.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-bg-card" data-audit-list>
          {groups.map((g) => {
            const d = dayOf(g.at), head = d !== day;
            day = d;
            return (
              <Fragment key={g.key}>
                {head && <div className="flex h-9 items-center border-b border-border px-5 text-xs font-semibold uppercase tracking-[0.08em] text-text-muted">{d}</div>}
                <MinuteHeader group={g} />
                {g.items.map((it) => it.kind === 'fold' ? (
                  <div key={it.key} className={`${lane} bg-white/[0.02]`}>
                    <span className="w-9 shrink-0 font-mono text-[13px] text-text-muted">{secondsOf(it.at)}</span>
                    <span className="w-14 shrink-0" />
                    <span className="min-w-0 flex-1 text-[13px] text-text-muted">
                      {it.count} {it.count === 1 ? 'search' : 'searches'} since {timeOf(it.from).slice(0, 5)}, each: {it.sample.map(writeText).join(', ')}
                    </span>
                    <button type="button" className="w-24 shrink-0 cursor-pointer border-none bg-transparent text-right text-[13px] text-accent hover:underline" onClick={() => setShowBook(true)}>Show</button>
                  </div>
                ) : (
                  <div key={it.entry.lastId} className={lane}>
                    <span className="w-9 shrink-0 font-mono text-[13px] text-text-secondary">{secondsOf(it.entry.at)}</span>
                    <span className="flex w-14 shrink-0"><span className={`${UI.badge} font-mono`}>{it.entry.who}</span></span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-4 gap-y-1">
                      {it.entry.writes.map((w) => (
                        <span key={`${w.op} ${w.table}`} className="whitespace-nowrap">
                          <span className={`text-sm font-semibold ${OP_TONE[w.op] ?? 'text-text-secondary'}`}>{w.op}</span>{' '}
                          <span className="font-mono text-[13px] text-text-primary">{w.table}</span>
                          {w.rows > 1 && <span className="text-xs text-text-muted"> · {w.rows} rows</span>}
                        </span>
                      ))}
                    </span>
                    <span className="w-24 shrink-0 truncate text-right font-mono text-xs text-text-muted" title={it.entry.requestId ?? 'no request'}>{it.entry.requestId?.slice(0, 8) ?? '—'}</span>
                  </div>
                ))}
              </Fragment>
            );
          })}
        </div>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        {next !== null && <button type="button" className={UI.btn} disabled={busy} onClick={() => void load(next, false)}>{busy ? 'Loading…' : 'Load older'}</button>}
        <span className="text-[13px] text-text-muted">Writes made outside a request (indexer, jobs, boot) are not audited since 2026-12-07; ORACLE_AUDIT_SYSTEM=1 turns them back on.</span>
      </div>
    </PageShell>
  );
}
