import { useState, useRef, useCallback, useEffect, useMemo, memo } from 'react';
import { pickSpace, useChromeLayout, useNavTo, useNavNodes, useStudioMode, useT } from '@ui-oracle/shared-ui';
import { search } from '../api/oracle';
import type { Document } from '../api/oracle';
import { fetchPaletteCollections, type PaletteCollection } from './palette/collections';
import { matchPages } from './palette/menuMatch';
import { isAction, paletteActions } from './palette/actions';
import { SPACE_PREFIX, spaceRows, usePaletteSpaces } from './palette/spaces';
import { autoPick } from './palette/autoselect';
import { PagesGroup } from './palette/PagesGroup';
import { ResultCard } from './palette/ResultCard';
import styles from './CommandPalette.module.css';
import { countLabel } from '../pages/search/countLabel';

interface CommandPaletteProps {
  onClose: () => void;
}

const MODES = ['hybrid', 'fts', 'vector'] as const;

export const CommandPalette = memo(function CommandPalette({ onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Document[]>([]);
  const [loading, setLoading] = useState(false);
  const [count, setCount] = useState<Parameters<typeof countLabel>[0]>({ total: 0 });
  const [searched, setSearched] = useState(false);
  const [mode, setMode] = useState<'hybrid' | 'fts' | 'vector'>('hybrid');
  const [models, setModels] = useState<PaletteCollection[]>([]);
  const [model, setModel] = useState<string>('');
  const [error, setError] = useState('');
  const [pageIdx, setPageIdx] = useState(-1);
  const t = useT();
  const nodes = useNavNodes();
  const [studioMode, setStudioMode] = useStudioMode();
  const [layout, setLayout] = useChromeLayout();
  const spaces = usePaletteSpaces(t);
  const pages = useMemo(() => [...paletteActions(query, studioMode, layout, t), ...spaceRows(query, spaces.options, spaces.currentId, t), ...matchPages(nodes, query)], [nodes, query, studioMode, layout, t, spaces.options, spaces.currentId]);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchTime, setSearchTime] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const navigate = useNavTo();
  // a page row goes there; an action row (#mode, #layout) flips the setting
  const pick = (path: string) => {
    if (path.startsWith(SPACE_PREFIX)) { onClose(); pickSpace(path.slice(SPACE_PREFIX.length), spaces.options.find((o) => o.id === spaces.currentId)); return; }
    if (isAction(path)) { if (path === '#mode') setStudioMode(studioMode === 'advanced' ? 'oracle' : 'advanced'); else setLayout(layout === 'sidebar' ? 'header' : 'sidebar'); }
    else navigate(path);
    onClose();
  };

  useEffect(() => {
    inputRef.current?.focus();
    // Double-focus for mobile
    setTimeout(() => inputRef.current?.click(), 50);
    // The model list is the server's: enabled collections only, the primary first. None enabled means no vector mode.
    fetchPaletteCollections().then((c) => {
      setModels(c.options);
      setModel(c.primary ?? '');
      if (!c.primary) setMode((m) => (m === 'vector' ? 'hybrid' : m));
    }).catch(() => {});
  }, []);

  const doSearch = useCallback(async (q: string, m: typeof mode, mod: string) => {
    if (!q.trim()) { setResults([]); setSearched(false); setCount({ total: 0 }); return; }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setSearched(true);
    setError('');
    setSelectedIdx(-1);
    setExpandedId(null);
    const start = performance.now();
    try {
      const data = await search(q.trim(), 'all', 20, m, mod || undefined);
      if (ac.signal.aborted) return;
      setResults(Array.isArray(data?.results) ? data.results : []);
      setCount({ ...data, total: data?.total || 0 });
      setSearchTime(Math.round(performance.now() - start));
    } catch (e: any) {
      if (e.name !== 'AbortError') {
        setResults([]);
        setCount({ total: 0 });
        setError(e?.message || 'search failed');
      }
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }, []);

  // the first matching row is chosen while typing (Enter goes there); Shift+Enter searches the notes
  useEffect(() => { setPageIdx(autoPick(query, pages.length)); }, [query, pages.length]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) { doSearch(query, mode, model); return; }   // Shift+Enter: always search the notes
      if (pageIdx >= 0 && pages[pageIdx]) {
        pick(pages[pageIdx].path);
      } else if (selectedIdx >= 0 && results[selectedIdx]) {
        navigate(`/doc/${encodeURIComponent(results[selectedIdx].id)}`);
        onClose();
      } else {
        doSearch(query, mode, model);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (selectedIdx < 0 && pageIdx < pages.length - 1) { setPageIdx(i => i + 1); return; }
      if (selectedIdx < 0 && results.length) setPageIdx(-1);
      setSelectedIdx(i => Math.min(i + 1, results.length - 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (selectedIdx === 0 && pages.length) { setSelectedIdx(-1); setPageIdx(pages.length - 1); return; }
      if (selectedIdx < 0) { setPageIdx(i => Math.max(i - 1, -1)); return; }
      setSelectedIdx(i => i - 1);
      return;
    }
  }, [query, mode, model, results, selectedIdx, pageIdx, pages, doSearch, onClose, navigate, pick]);

  // Scroll selected into view
  useEffect(() => {
    if (selectedIdx >= 0 && listRef.current) {
      const el = listRef.current.children[selectedIdx] as HTMLElement;
      el?.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIdx]);

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="Command palette" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.palette}>
        {/* Search bar */}
        <div className={styles.searchBar}>
          <svg className={styles.searchIcon} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <circle cx={11} cy={11} r={8} />
            <line x1={21} y1={21} x2={16.65} y2={16.65} />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => { setQuery(e.target.value); setSelectedIdx(-1); }}
            onKeyDown={handleKeyDown}
            className={styles.input}
            placeholder="Search Oracle..."
            autoFocus
            spellCheck={false}
            autoComplete="off"
          />
          {loading && <div className={styles.spinner} />}
        </div>

        {/* Controls bar */}
        <div className={styles.controlsBar}>
          <div className={styles.toggleGroup}>
            {MODES.filter(m => m !== 'vector' || models.length > 0).map(m => (
              <button
                key={m}
                className={`${styles.toggleBtn} ${mode === m ? styles.toggleActive : ''}`}
                onClick={() => { setMode(m); if (query.trim()) doSearch(query, m, model); }}
              >
                {m}
              </button>
            ))}
          </div>
          <div className={styles.toggleGroup}>
            {models.map(m => (
              <button
                key={m.key}
                className={`${styles.toggleBtn} ${model === m.key ? styles.toggleActive : ''}`}
                onClick={() => { setModel(m.key); if (query.trim()) doSearch(query, mode, m.key); }}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Meta bar */}
        {searched && !loading && (
          <div className={styles.metaBar}>
            <span>{countLabel(count)}</span>
            <span>{searchTime}ms</span>
          </div>
        )}

        {/* Results */}
        <div className={styles.resultList} ref={listRef}>
          <PagesGroup title={t('palette.pages')} pages={pages} selected={pageIdx} onPick={pick} />
          {error && <div className={styles.empty} role="alert">{t('palette.searchFailed', { error })}</div>}
          {!searched && !loading && (
            <div className={styles.hints}>
              <div className={styles.hintsLabel}>Try searching</div>
              <div className={styles.hintsList}>
                {['trust', 'oracle philosophy', 'คุณภาพอากาศ', 'git workflow', 'embedding'].map(term => (
                  <button
                    key={term}
                    className={styles.hintBtn}
                    onClick={() => { setQuery(term); doSearch(term, mode, model); }}
                  >
                    {term}
                  </button>
                ))}
              </div>
            </div>
          )}

          {searched && !loading && !error && results.length === 0 && (
            <div className={styles.empty}>No results for "{query}"</div>
          )}

          {results.map((doc, i) => (
            <ResultCard key={doc.id} doc={doc} rank={i + 1} selected={i === selectedIdx} expanded={expandedId === doc.id}
              onToggle={() => setExpandedId(expandedId === doc.id ? null : doc.id)}
              onOpen={() => { navigate(`/doc/${encodeURIComponent(doc.id)}`); onClose(); }} />
          ))}
        </div>

        {/* Footer */}
        <div className={styles.footer}>
          <span><kbd>Enter</kbd> go · <kbd>Shift</kbd>+<kbd>Enter</kbd> search notes · <kbd>↑↓</kbd> navigate · <kbd>Esc</kbd> close · double-click → detail</span>
          <span>arra-oracle</span>
        </div>
      </div>
    </div>
  );
});
