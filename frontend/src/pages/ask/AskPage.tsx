import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, PageHeader, PageShell } from '@ui-oracle/shared-ui';
import { postAsk } from '../../api/ask';
import { asOfInputToIso, askSummary, type AskRequest, type AskResponse } from './askModel';
import { AskResult, WarningPanel } from './AskResult';

type PageState = 'idle' | 'loading' | 'ready' | 'error';
type AskClient = (request: AskRequest) => Promise<AskResponse>;
type Props = { client?: AskClient; initialResponse?: AskResponse; initialQuestion?: string };

const FIELD =
  'w-full rounded-lg border border-border bg-bg-primary px-4 py-3 text-sm text-text-primary placeholder:text-text-muted outline-none focus:border-accent';

export function AskPage({ client = postAsk, initialResponse, initialQuestion = '' }: Props) {
  const [searchParams, setSearchParams] = useSearchParams();
  const routeQuestion = searchParams.get('q')?.trim() ?? '';
  const [question, setQuestion] = useState(initialQuestion || initialResponse?.query || routeQuestion);
  const [asOf, setAsOf] = useState('');
  const [state, setState] = useState<PageState>(initialResponse ? 'ready' : 'idle');
  const [response, setResponse] = useState<AskResponse | null>(initialResponse ?? null);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = question.trim();
    if (!q) return;
    setState('loading');
    setError('');
    setSearchParams({ q }, { replace: true });
    try {
      setResponse(await client({ question: q, asOf: asOfInputToIso(asOf), limit: 8 }));
      setState('ready');
    } catch (err) {
      setResponse(null);
      setError(err instanceof Error ? err.message : String(err));
      setState('error');
    }
  }

  const loading = state === 'loading';

  return (
    <PageShell width="wide">
      <PageHeader title="Ask the Oracle" subtitle={askSummary(state === 'ready' ? response : null)} />

      <form aria-label="Ask Oracle form" onSubmit={submit} className="mb-6 rounded-xl border border-border bg-bg-card px-5 py-4">
        <label className="mb-1.5 block font-mono text-xs text-text-muted" htmlFor="ask-question">question</label>
        <textarea
          id="ask-question"
          className={`${FIELD} min-h-24 resize-y`}
          placeholder="What does the Oracle know about…"
          value={question}
          onChange={(e) => setQuestion(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
          }}
        />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1">
            <span className="mb-1.5 block font-mono text-xs text-text-muted">as of (optional)</span>
            <input className={FIELD} type="datetime-local" value={asOf} onChange={(e) => setAsOf(e.currentTarget.value)} />
          </label>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="cursor-pointer rounded-lg border border-accent/30 bg-accent/15 px-5 py-3 font-mono text-sm font-bold text-accent transition-colors hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Consulting…' : 'Ask'}
          </button>
        </div>
        {state === 'error' && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      </form>

      {response && <WarningPanel warnings={response.warnings} />}
      {state === 'idle' && (
        <EmptyState title="Ask a question to get a cited answer.">
          Answers link each claim to the indexed source it came from, and say so when there is no evidence.
        </EmptyState>
      )}
      {loading && <div className="py-12 text-center font-mono text-sm text-text-muted">Consulting indexed memory…</div>}
      {response && !loading && <AskResult response={response} />}
    </PageShell>
  );
}

export default AskPage;
