// Vector search: query + collection, results in place. ?q= (and ?model=) make it linkable,
// which replaces the retired separate "results" page.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '@ui-oracle/shared-ui';
import { getIndexModels, vectorSearch } from '../../api/vector';
import {
  collectionLabel, collectionsFromModels, contentPreview, distanceLabel, distancePercent, FALLBACK_COLLECTIONS,
  normalizeSearchResponse, resultConcepts, resultTitle, searchStatus,
} from './lib/search';
import { errorText, type LoadState, type VectorSearchResult } from './lib/types';
import { MemoryHealthPanel } from '../memory/MemoryHealthPanel';
import { inputCls, Notice, Pill, primaryBtn, ProgressBar, Stat } from './ui';

export function VectorSearch() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get('q') ?? '';
  const urlModel = params.get('model') ?? '';
  const [collections, setCollections] = useState(FALLBACK_COLLECTIONS);
  const [model, setModel] = useState(urlModel || FALLBACK_COLLECTIONS[0].key);
  const [query, setQuery] = useState(urlQuery);
  const [results, setResults] = useState<VectorSearchResult[]>([]);
  const [total, setTotal] = useState(0);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getIndexModels()
      .then((res) => {
        if (!active) return;
        const next = collectionsFromModels(res);
        setCollections(next);
        setModel((cur) => (next.some((c) => c.key === cur) ? cur : next[0].key));
      })
      .catch(() => { /* fallback collections stay */ });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setQuery(urlQuery);
    if (urlModel) setModel(urlModel);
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
    setParams({ q, model });
  }

  const status = useMemo(() => searchStatus(state, urlQuery.trim(), results.length, total), [state, urlQuery, results.length, total]);

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} aria-label="Vector search" className="grid gap-2 md:grid-cols-[minmax(0,1fr)_16rem_auto]">
        <input type="search" aria-label="Vector search query" className={inputCls} placeholder="Search vector memory…"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <select aria-label="Vector collection" className={inputCls} value={model} onChange={(e) => setModel(e.target.value)}>
          {collections.map((c) => <option key={c.key} value={c.key}>{collectionLabel(c)}</option>)}
        </select>
        <button type="submit" className={primaryBtn} disabled={state === 'loading' || !query.trim()}>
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
