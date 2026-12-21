import { AppLink, useT } from '@ui-oracle/shared-ui';
import { docHref, foundItem, searchHref } from './docLink';
import type { FoundFile, FoundRef, TraceDetail } from './types';

const card = 'rounded-xl border border-border bg-bg-card p-4 md:p-6';
const head = 'mb-4 text-sm font-semibold uppercase tracking-wide text-accent';

/** A found document: its path text, linked to /doc/<id> when it has an id, else to a Search for its name. */
function DocItem({ entry, index, extra }: { entry: FoundRef | FoundFile; index: number; extra?: React.ReactNode }) {
  const t = useT();
  const it = foundItem(entry, index);
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="break-all font-mono text-[13px] text-text-primary">{it.text}</span>
      {extra}
      {it.docId
        ? <AppLink to={docHref(it.docId)} data-doc-link={it.docId} className="text-xs text-accent">{t('traces.openDoc')}</AppLink>
        : it.searchTerm && <AppLink to={searchHref(it.searchTerm)} data-doc-search={it.searchTerm} className="text-xs text-text-muted hover:text-accent">{t('traces.searchFor')}</AppLink>}
    </li>
  );
}

function DocSection({ title, entries }: { title: string; entries: Array<FoundRef | FoundFile> }) {
  if (!entries.length) return null;
  return (
    <section className={card}>
      <h3 className={head}>{title} ({entries.length})</h3>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">{entries.map((e, i) => (
        <DocItem key={i} entry={e} index={i} extra={typeof e === 'object' && 'confidence' in e && e.confidence ? <span className="rounded bg-green-500/15 px-2 py-0.5 text-[11px] text-green-300">{e.confidence}</span> : undefined} />
      ))}</ul>
    </section>
  );
}

function commitUrl(project: string | null, hash: string) {
  return project ? `https://${project.includes('github.com') ? project : `github.com/${project}`}/commit/${hash}` : null;
}

/** Everything the trace found: files, commits, issues, retrospectives, learnings, resonance. Empty groups draw nothing. */
export function FoundItems({ trace }: { trace: TraceDetail }) {
  const t = useT();
  const commits = trace.foundCommits ?? [];
  const issues = trace.foundIssues ?? [];
  return (
    <div className="flex flex-col gap-6">
      <DocSection title={t('traces.found.files')} entries={trace.foundFiles ?? []} />
      {commits.length > 0 && (
        <section className={card}>
          <h3 className={head}>{t('traces.found.commits')} ({commits.length})</h3>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {commits.map((c, i) => {
              const url = commitUrl(trace.project, c.hash);
              const short = c.shortHash || c.hash?.slice(0, 7);
              return (
                <li key={i} className="flex items-start gap-3">
                  {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded bg-white/5 px-2 py-1 font-mono text-xs text-accent">{short}</a> : <code className="shrink-0 rounded bg-white/5 px-2 py-1 text-xs text-accent">{short}</code>}
                  <span className="min-w-0 flex-1 text-sm text-text-primary">{c.message}</span>
                  {c.date && <span className="shrink-0 text-xs text-text-muted">{c.date}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {issues.length > 0 && (
        <section className={card}>
          <h3 className={head}>{t('traces.found.issues')} ({issues.length})</h3>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {issues.map((s, i) => {
              const url = s.url || (trace.project ? `https://${trace.project}/issues/${s.number}` : null);
              return (
                <li key={i} className="flex items-center gap-3">
                  <span className={`shrink-0 rounded px-2 py-1 font-mono text-xs ${s.state === 'open' ? 'bg-green-500/15 text-green-300' : 'bg-violet-500/15 text-violet-300'}`}>#{s.number}</span>
                  {url ? <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm text-text-primary hover:text-accent">{s.title}</a> : <span className="text-sm text-text-primary">{s.title}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <DocSection title={t('traces.found.retros')} entries={trace.foundRetrospectives ?? []} />
      <DocSection title={t('traces.found.learnings')} entries={trace.foundLearnings ?? []} />
      <DocSection title={t('traces.found.resonance')} entries={trace.foundResonance ?? []} />
    </div>
  );
}
