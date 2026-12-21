import { useEffect, useRef, useState } from 'react';
import { loadTraceList, type TraceListQuery } from './api';
import { TracesListView } from './TracesListView';
import type { TraceSummary } from './types';

/** Route /traces. Every filter change asks the server again from offset 0; Load more asks for the rows after the ones drawn. */
export function TracesList() {
  const [filter, setFilter] = useState({ status: 'all', project: '', query: '' });
  const [text, setText] = useState('');
  const [rows, setRows] = useState<TraceSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [failure, setFailure] = useState<{ message: string; code: number }>({ message: '', code: 0 });
  const [loadingMore, setLoadingMore] = useState(false);
  const [projectText, setProjectText] = useState('');
  const latest = useRef(0);   // an answer for an earlier filter must not replace a later one

  async function run(q: TraceListQuery) {
    const mine = ++latest.current;
    const more = q.offset > 0;
    if (more) setLoadingMore(true); else setStatus('loading');
    const res = await loadTraceList(q);
    if (mine !== latest.current) return;
    setLoadingMore(false);
    if (!res.ok) { if (!more) { setRows([]); setTotal(0); setFailure({ message: res.message, code: res.status }); setStatus('error'); } return; }
    setRows((old) => more ? [...old, ...res.data.traces.filter((n) => !old.some((o) => o.traceId === n.traceId))] : res.data.traces);
    setTotal(res.data.total);
    setStatus('ready');
  }

  useEffect(() => { void run({ ...filter, offset: 0 }); }, [filter]);
  // the text and project filters wait for a pause in typing
  useEffect(() => {
    const id = setTimeout(() => setFilter((f) => f.query === text && f.project === projectText.trim() ? f : { ...f, query: text, project: projectText.trim() }), 300);
    return () => clearTimeout(id);
  }, [text, projectText]);

  return <TracesListView traces={rows} total={total} status={status} error={failure.message} errorCode={failure.code} loadingMore={loadingMore}
    statusFilter={filter.status} project={projectText} query={text}
    onStatus={(s) => setFilter((f) => ({ ...f, status: s }))} onProject={setProjectText} onQuery={setText}
    onMore={() => void run({ ...filter, offset: rows.length })} />;
}
