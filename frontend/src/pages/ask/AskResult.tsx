import {
  answerTokens, askMetaLine, confidenceLabel, warningLabel,
  type AskResponse, type AskSource,
} from './askModel';

function CitationLink({ index }: { index: number }) {
  return (
    <a
      href={`#source-${index}`}
      className="mx-0.5 inline-flex rounded px-1.5 py-0.5 align-baseline font-mono text-[11px] font-bold text-accent bg-accent/15 hover:bg-accent/25 no-underline"
    >
      [{index}]
    </a>
  );
}

function AnswerWithCitations({ answer }: { answer: string }) {
  return (
    <div className="whitespace-pre-wrap text-[15px] leading-7 text-text-primary">
      {answerTokens(answer).map((t, i) =>
        t.citation ? <CitationLink key={`c${i}`} index={t.citation} /> : <span key={`t${i}`}>{t.text}</span>,
      )}
    </div>
  );
}

export function WarningPanel({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <section aria-label="Evidence warnings" className="mb-6 rounded-xl border border-warning/30 bg-warning/10 px-5 py-4">
      <h2 className="mb-2 font-mono text-xs font-bold uppercase tracking-wider text-warning">Evidence warnings</h2>
      <ul className="space-y-1 text-sm text-text-secondary">
        {warnings.map((w) => (
          <li key={w}><span className="font-medium text-warning">{warningLabel(w)}:</span> {w}</li>
        ))}
      </ul>
    </section>
  );
}

function HonestEmpty({ query }: { query: string }) {
  return (
    <div aria-label="No evidence answer">
      <p className="text-base font-medium text-text-primary">No evidence — refusing to guess.</p>
      <p className="mt-2 text-sm text-text-secondary">
        No indexed source was strong enough to answer “{query}”. Try a narrower question, index more notes, or change the
        as-of date.
      </p>
    </div>
  );
}

function SourceCard({ source }: { source: AskSource }) {
  return (
    <article
      id={`source-${source.index}`}
      aria-label={`Source ${source.index}`}
      className="scroll-mt-24 rounded-xl border border-border bg-bg-card px-4 py-3"
    >
      <div className="mb-2 flex flex-wrap items-center gap-2 font-mono text-[10px]">
        <span className="rounded bg-accent/15 px-1.5 py-0.5 font-bold text-accent">[{source.index}]</span>
        {source.stale && <span className="rounded bg-warning/15 px-1.5 py-0.5 text-warning">stale</span>}
        {source.type && <span className="rounded border border-border px-1.5 py-0.5 text-text-muted">{source.type}</span>}
        <span className="ml-auto text-text-muted">conf {confidenceLabel(source.confidence)}</span>
      </div>
      <h3 className="break-words text-sm font-semibold text-text-primary">{source.title}</h3>
      <p className="mt-0.5 break-all font-mono text-[11px] text-text-muted">{source.sourceFile || source.id}</p>
      <p className="mt-2 line-clamp-4 text-[13px] leading-5 text-text-secondary">{source.excerpt || 'No excerpt returned.'}</p>
      {source.supersededBy && (
        <p className="mt-2 text-xs text-warning">
          Superseded by {source.supersededBy}{source.supersededReason ? `: ${source.supersededReason}` : ''}
        </p>
      )}
      {source.entityMatches?.length ? (
        <p className="mt-2 text-xs text-accent">Entity matches: {source.entityMatches.join(', ')}</p>
      ) : null}
    </article>
  );
}

export function AskResult({ response }: { response: AskResponse }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section aria-label="Ask answer" className="min-w-0 rounded-xl border border-border bg-bg-card px-5 py-4">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">Answer</h2>
          <span className="truncate font-mono text-[11px] text-text-muted">{askMetaLine(response)}</span>
        </div>
        {response.noEvidence ? <HonestEmpty query={response.query} /> : <AnswerWithCitations answer={response.answer} />}
      </section>
      <aside aria-label="Sources" className="flex min-w-0 flex-col gap-3">
        <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-text-muted">
          Sources ({response.sources.length})
        </h2>
        {response.sources.length
          ? response.sources.map((s) => <SourceCard key={`${s.index}:${s.id}`} source={s} />)
          : <div className="rounded-xl border border-border bg-bg-card px-4 py-3 text-sm text-text-secondary">No sources returned.</div>}
      </aside>
    </div>
  );
}
