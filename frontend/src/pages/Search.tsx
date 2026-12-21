import { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PageShell, PageHeader, EmptyState, UI, ZEBRA_CARD_ROW, useStudioMode, useT } from '@ui-oracle/shared-ui';
import type { Document } from '../api/oracle';
import { LogCard } from '../components/LogCard';
import { ModelCards } from '../components/model-picker/ModelCards';
import { chosenModel, offeredModels } from '../components/model-picker/options';
import { modelFromUrl, urlWithModel, urlWithQuery, withoutUnknownModel } from '../components/model-picker/urlModel';
import { useModelChoices } from '../components/model-picker/useModelChoices';
import { ReplacedLine } from '../components/SupersedeTrace';
import { SaveTraceButton } from './search/SaveTraceButton';
import { showModelPicker } from './searchControls';
import { searchForUrl } from './searchUrl';

const RECENT_KEY = 'oracle-recent-searches';
const RECENT_LIMIT = 8;

function getRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

function rememberSearch(q: string): string[] {
  const term = q.trim();
  if (!term) return getRecent();
  // most-recent first, case-insensitive dedup, capped
  const next = [term, ...getRecent().filter((t) => t.toLowerCase() !== term.toLowerCase())].slice(0, RECENT_LIMIT);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* storage unavailable — ignore */
  }
  return next;
}

const CHIP =
  'bg-bg-card border border-border text-text-secondary px-4 py-2 rounded-[20px] cursor-pointer text-sm transition-all duration-200 hover:border-accent hover:text-accent';

export function Search() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [results, setResults] = useState<Document[]>([]);
  const [loading, setLoading] = useState(false);
  const [total, setTotal] = useState(0);
  const [capped, setCapped] = useState(false);   // the server stops counting at 10,000 (src/search/fts-count.ts)
  const [searched, setSearched] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => getRecent());
  // The model picker (#3179): the server's enabled collections plus `multi`. The choice is `?model=` in the URL;
  // the primary is the default and leaves the URL without it.
  const choices = useModelChoices();
  const offered = offeredModels(choices.options);
  const [mode] = useStudioMode();
  const t = useT();
  const picker = showModelPicker(mode, offered);
  const latest = useRef(0);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) {
      setQuery(q);
      doSearch(searchParams);
    }
  }, [searchParams]);

  // A link that names a collection this server does not offer would be refused (400): drop it, the primary answers.
  useEffect(() => {
    if (choices.status !== 'ready') return;
    const fixed = withoutUnknownModel(searchParams, choices.options.map((c) => c.key));
    if (fixed) setSearchParams(fixed, { replace: true });
  }, [choices, searchParams, setSearchParams]);

  async function doSearch(params: URLSearchParams) {
    const q = params.get('q') ?? '';
    if (!q.trim()) return;

    const mine = ++latest.current;   // a slower answer for an earlier model or query must not replace a later one
    setLoading(true);
    setSearched(true);
    try {
      const data = await searchForUrl(params);
      if (mine !== latest.current) return;
      setResults(data.results);
      setTotal(data.total);
      setCapped(Boolean(data.totalCapped));
      setRecent(rememberSearch(q));
    } catch {
      if (mine !== latest.current) return;
      setResults([]);   // a refused search (400) is an empty list, not an unhandled rejection
      setTotal(0);
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }

  // Used by the form and the Recent/suggestion chips. Updating searchParams
  // triggers doSearch via the effect above. The chosen model stays in the URL.
  function runSearch(term: string) {
    const q = term.trim();
    if (!q) return;
    setQuery(q);
    setSearchParams(urlWithQuery(searchParams, q));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSearch(query);
  }

  return (
    <PageShell width="reading">
      <PageHeader title="Search Oracle" />
      {/* One column: the form, the results and the chips all use the page's reading column (no inner 720 cap), so the box and the
          centred chips share one centre (Nat 2026-12-21: the box sat left while the chips centred on a narrower column). */}
      {/* the model choice: square boxes above the box, plain to see and to click (Nat 2026-12-21) */}
      {picker && (
        <div className="mb-4 flex min-w-0 flex-col gap-2" data-model-row>
          <span className="text-[12px] text-text-secondary">{t('search.model.label')}</span>
          <ModelCards collections={choices.options}
            value={chosenModel(modelFromUrl(searchParams), offered, choices.primary)}
            onChange={(choice) => setSearchParams(urlWithModel(searchParams, choice, choices.primary))} />
        </div>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 mb-8">
        <input
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search for patterns, principles, learnings..."
          className={`${UI.input} input-lg h-14 flex-1 min-w-0 text-lg [&::-webkit-search-cancel-button]:hidden [&::-webkit-clear-button]:hidden [&::-ms-clear]:hidden`}
          data-search-input
          style={{ WebkitAppearance: 'none' }}
          autoFocus
        />
        <button
          type="submit"
          className={`${UI.btnPrimary} btn-lg h-14 px-8 text-base`}
        >
          Search
        </button>
      </form>

      {loading && <div className="text-center text-text-muted py-12">Searching...</div>}

      {!loading && searched && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
            <p className="text-text-secondary text-sm">
              {total.toLocaleString()}{capped ? '+' : ''} results for "{searchParams.get('q')}"
            </p>
            {/* No key needed: every search sets loading, which unmounts this, so each result set gets a fresh button. */}
            {results.length > 0 && <SaveTraceButton query={searchParams.get('q') ?? ''} results={results} />}
          </div>

          {results.length > 0 ? (
            <div className="flex flex-col">
              {results.map(doc => (
                // LogCard fills itself from --bg-card, so the row hands it the zebra tone rather than painting behind it
                <div key={doc.id} className={ZEBRA_CARD_ROW}>
                  <LogCard doc={doc} />
                  <ReplacedLine chain={doc.chain} />
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="No results found.">Try a different search term.</EmptyState>
          )}
        </div>
      )}

      {!searched && (
        <div className="text-center mt-12">
          {recent.length > 0 && (
            <div className="mb-8">
              <div className="flex items-center justify-center gap-3 mb-4">
                <p className="text-text-muted text-sm">Recent searches</p>
                <button
                  type="button"
                  onClick={() => {
                    try { localStorage.removeItem(RECENT_KEY); } catch { /* ignore */ }
                    setRecent([]);
                  }}
                  className={UI.btnGhost}
                >
                  clear
                </button>
              </div>
              <div className="flex justify-center gap-2 flex-wrap">
                {recent.map(term => (
                  <button key={term} type="button" onClick={() => runSearch(term)} className={CHIP}>
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="text-text-secondary text-sm mb-4">Try searching for:</p>
          <div className="flex justify-center gap-2 flex-wrap">
            {['trust', 'safety', 'git', 'context', 'pattern'].map(term => (
              <button key={term} type="button" onClick={() => runSearch(term)} className={CHIP}>
                {term}
              </button>
            ))}
          </div>
        </div>
      )}
    </PageShell>
  );
}
