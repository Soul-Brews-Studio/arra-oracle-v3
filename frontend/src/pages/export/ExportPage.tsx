import { useCallback, useEffect, useRef, useState } from 'react';
import { PageHeader, PageShell, Segmented, UI } from '@ui-oracle/shared-ui';
import { exportProgressUrl, listExportCollections, runExport } from '../../api/export';
import { errorText } from '../status/envelope';
import { applyPatch, IDLE_PROGRESS, progressPatch, type ExportDownloadLink, type ExportProgressState } from './exportJob';
import { collectionLabel, DEFAULT_V2_URL, normalizeBackendUrl, type ExportCollection, type ExportFormat, type ExportSource } from './exportModel';
import { FormatPicker, ProgressCard, Section } from './ExportParts';

const V2_URL_KEY = 'arra-oracle:export-v2-url';
const SOURCES = [{ key: 'local', label: 'This oracle' }, { key: 'oracle-v2', label: 'Oracle v2 backend' }];

function savedV2Url(): string {
  try { return localStorage.getItem(V2_URL_KEY) || DEFAULT_V2_URL; } catch { return DEFAULT_V2_URL; }
}

export function ExportPage() {
  const [source, setSource] = useState<ExportSource>('local');
  const [v2Url, setV2Url] = useState(savedV2Url);
  const [loadState, setLoadState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [loadError, setLoadError] = useState('');
  const [collections, setCollections] = useState<ExportCollection[]>([]);
  const [formats, setFormats] = useState<ExportFormat[]>([]);
  const [collection, setCollection] = useState('');
  const [format, setFormat] = useState<ExportFormat>('json');
  const [includeGraph, setIncludeGraph] = useState(true);
  const [progress, setProgress] = useState<ExportProgressState>(IDLE_PROGRESS);
  const [link, setLink] = useState<ExportDownloadLink | null>(null);
  const stream = useRef<EventSource | null>(null);

  const closeStream = () => { stream.current?.close(); stream.current = null; };
  const resetRun = () => { closeStream(); setProgress(IDLE_PROGRESS); setLink(null); };

  const load = useCallback(async (from: ExportSource, url: string) => {
    resetRun();
    setLoadState('loading');
    setLoadError('');
    try {
      const catalog = await listExportCollections(from, url);
      setCollections(catalog.collections);
      setFormats(catalog.formats);
      setCollection((cur) => (catalog.collections.some((c) => c.id === cur) ? cur : catalog.collections[0]?.id ?? ''));
      setFormat((cur) => (catalog.formats.includes(cur) ? cur : catalog.formats[0] ?? 'json'));
      setLoadState('ready');
    } catch (cause) {
      setCollections([]);
      setCollection('');
      setLoadError(errorText(cause));
      setLoadState('error');
    }
  }, []);

  useEffect(() => { void load('local', ''); return closeStream; }, [load]);

  function pickSource(next: string) {
    const s = next as ExportSource;
    setSource(s);
    setCollections([]);
    setCollection('');
    resetRun();
    if (s === 'local') void load('local', '');
    else setLoadState('idle');
  }

  function listV2() {
    const url = normalizeBackendUrl(v2Url);
    setV2Url(url);
    try { localStorage.setItem(V2_URL_KEY, url); } catch { /* storage unavailable */ }
    void load('oracle-v2', url);
  }

  function follow(jobId: string) {
    closeStream();
    if (typeof EventSource === 'undefined') return;
    const es = new EventSource(exportProgressUrl(jobId));
    stream.current = es;
    const update = (event: MessageEvent) => {
      try {
        const patch = progressPatch(JSON.parse(event.data));
        setProgress((cur) => applyPatch(cur, patch));
        if (patch.status === 'done' || patch.status === 'error') closeStream();
      } catch { /* malformed event: keep the last known state */ }
    };
    es.addEventListener('progress', update);
    es.onmessage = update;
    es.onerror = closeStream;
  }

  async function start() {
    if (!collection) return;
    resetRun();
    setProgress({ ...IDLE_PROGRESS, status: 'starting' });
    try {
      const { link: next, patch } = await runExport({ source, collection, format, includeGraph, oracleV2Url: v2Url });
      setLink(next);
      const status = patch.status ?? 'done';
      setProgress((cur) => applyPatch(cur, { ...patch, status, progress: patch.progress ?? (status === 'done' ? 100 : 0), downloadUrl: next.url, filename: next.filename }));
      if (status === 'running' && patch.jobId) follow(patch.jobId);
    } catch (cause) {
      setProgress((cur) => ({ ...cur, status: 'error', error: errorText(cause) }));
    }
  }

  const busy = progress.status === 'starting' || progress.status === 'running';
  const selected = collections.find((c) => c.id === collection);

  return (
    <PageShell width="wide">
      <PageHeader
        title="Export"
        subtitle="Download a collection as JSON, JSONL, CSV or Markdown — from this oracle or an old Oracle v2"
        actions={<Segmented label="Export source" items={SOURCES} value={source} onChange={pickSource} />}
      />

      {source === 'oracle-v2' && (
        <Section title="Oracle v2 backend" subtitle="This server fetches from the old backend for you — the URL only has to be reachable from the oracle." className="mb-6">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input className={UI.input} value={v2Url} placeholder={DEFAULT_V2_URL} onChange={(e) => setV2Url(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') listV2(); }} aria-label="Oracle v2 URL" />
            <button type="button" className={UI.btnPrimary} onClick={listV2} disabled={loadState === 'loading'}>List collections</button>
          </div>
        </Section>
      )}

      {loadState === 'loading' && <div className="text-center text-sm text-text-secondary py-8">Loading collections…</div>}
      {loadState === 'error' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg text-sm mb-6 border border-red-400/25 bg-red-400/10 text-red-300">
          <span>Could not load collections: {loadError}</span>
          <button type="button" className={UI.btn} onClick={() => (source === 'local' ? void load('local', '') : listV2())}>Retry</button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2 mb-6">
        <Section title="Collection" subtitle={loadState === 'ready' ? `${collections.length} available` : undefined}>
          <select className={`${UI.select} w-full`} aria-label="Export collection" disabled={!collections.length || busy} value={collection} onChange={(e) => { setCollection(e.target.value); resetRun(); }}>
            {collections.length ? collections.map((c) => <option key={c.id} value={c.id}>{collectionLabel(c)}</option>) : <option value="">No collections loaded</option>}
          </select>
          {selected?.description && <p className="mt-2 text-xs text-text-secondary">{selected.description}</p>}
          {loadState === 'ready' && !collections.length && (
            <p className="mt-3 text-sm text-text-muted">No collections are available from this backend.</p>
          )}
          {source === 'local' && (
            <label className="mt-4 flex cursor-pointer items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-white/[0.02] px-3 py-2.5 text-sm text-text-primary">
              <span>Include graph relationships in the file</span>
              <input type="checkbox" className={UI.toggle} checked={includeGraph} onChange={(e) => { setIncludeGraph(e.target.checked); resetRun(); }} />
            </label>
          )}
        </Section>
        <Section title="Format">
          <FormatPicker formats={formats.length ? formats : ['json']} value={format} onChange={(f) => { setFormat(f); resetRun(); }} />
          <button type="button" className={`${UI.btnPrimary} mt-4`} disabled={!collection || loadState !== 'ready' || busy} onClick={() => void start()}>
            {busy ? 'Exporting…' : 'Export and prepare download'}
          </button>
        </Section>
      </div>

      <ProgressCard state={progress} link={link} onRetry={() => void start()} />
    </PageShell>
  );
}
