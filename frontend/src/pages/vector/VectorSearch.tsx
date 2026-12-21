// Vector search: query + collection, results in place. ?q= (and ?model=) make it linkable,
// which replaces the retired separate "results" page.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState, UI, useT } from '@ui-oracle/shared-ui';
import { vectorSearch } from '../../api/vector';
import { ModelPicker } from '../../components/model-picker/ModelPicker';
import { chosenModel, offeredModels } from '../../components/model-picker/options';
import { useModelChoices } from '../../components/model-picker/useModelChoices';
import {
  contentPreview, distanceLabel, distancePercent, normalizeSearchResponse, queryTabChoices, resultConcepts, resultTitle, searchStatus,
} from './lib/search';
import { errorText, type LoadState, type VectorSearchResult } from './lib/types';
import { MemoryHealthPanel } from '../memory/MemoryHealthPanel';
import { Notice, Pill, ProgressBar, Stat } from './ui';

export function VectorSearch() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') ?? '';
  const urlModel = params.get('model') ?? '';
  // The same picker as Search (#3179), from the server's enabled collections; the default is its primary. This tab
  // has no `multi`: GET /api/vector/search answers it with 404 "Unknown vector collection: multi".
  const choices = queryTabChoices(useModelChoices());
  const [picked, setPicked] = useState(urlModel);
  const model = chosenModel(picked || undefined, offeredModels(choices.options, false), choices.primary);
  const [query, setQuery] = useState(urlQuery);
  const [results, setResults] = useState<VectorSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    setQuery(urlQuery);
    if (urlModel) setPicked(urlModel);
    if (!urlQuery.trim()) {
      setResults([]);
      setTotal(0);
      setState('idle');
      return;
    }
    let active = true;
    setState('loading');
    setError('');
    vectorSearch({ q: urlQuery.trim(), limit: 20, model: urlModel || undefined })
      .then((res) => {
        if (!active) return;
        const norm = normalizeSearchResponse(res);
        setResults(norm.results);
        setTotal(norm.total);
        setState('ready');
      })
      .catch((cause) => {
        if (!active) return;
        setResults([]);
        setTotal(0);
        setError(errorText(cause));
        setState('error');
      });
    return () => { active = false; };
  }, [urlQuery, urlModel]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    // This tab has always written ?model=, the primary included. With no list yet (or none enabled) there is nothing
    // to name: the request goes without one and the server answers with its primary.
    setParams(model ? { q, model } : { q });
  }

  const status = useMemo(() => searchStatus(state, urlQuery.trim(), results.length, total), [state, urlQuery, results.length, total]);

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} aria-label="Vector search" className="grid gap-2 md:grid-cols-[minmax(0,1fr)_16rem_auto]">
        <input type="search" aria-label="Vector search query" className={UI.input} placeholder="Search vector memory…"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <ModelPicker collections={choices.options} multi={false} value={model} onChange={setPicked}
          placeholder={choices.status === 'loading' ? t('common.loading') : t('search.model.none')} />
        <button type="submit" className={UI.btnPrimary} disabled={state === 'loading' || !query.trim()}>
          {state === 'loading' ? 'Searching…' : 'Search'}
        </button>
      </form>
      <p className="font-mono text-[13px] text-text-secondary">{status}</p>
      {error && <Notice tone="err" title="Vector search failed.">{error}</Notice>}
      {state === 'ready' && results.length === 0 && (
        <EmptyState title={`No vector matches for “${urlQuery.trim()}”.`}>
          The collection may be empty; build it from the Index tab.
        </EmptyState>
      )}
      {state === 'ready' && results.length > 0 && <MemoryHealthPanel results={results} ready />}
      <div className="grid gap-3 lg:grid-cols-2" aria-busy={state === 'loading'}>
        {state !== 'loading' && results.map((r) => <ResultCard key={r.id} result={r} />)}
      </div>
    </div>
  );
}

function ResultCard({ result }: { result: VectorSearchResult }) {
  const concepts = resultConcepts(result);
  return (
    <article className="min-w-0 bg-bg-card border border-border rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-medium text-text-primary [overflow-wrap:anywhere]">{resultTitle(result)}</h3>
        <Pill tone="accent">distance {distanceLabel(result)}</Pill>
      </div>
      <p className="mt-1.5 text-sm leading-6 text-text-secondary">{contentPreview(result.content)}</p>
      <div className="mt-3"><ProgressBar percent={distancePercent(result)} /></div>
      <dl className="mt-3 grid gap-2 sm:grid-cols-3">
        <Stat label="Type">{result.type || '—'}</Stat>
        <Stat label="Source">{result.source_file || '—'}</Stat>
        <Stat label="Model">{result.model || 'selected collection'}</Stat>
      </dl>
      {concepts.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">{concepts.map((c) => <Pill key={c} tone="accent">{c}</Pill>)}</div>
      )}
    </article>
  );
}
