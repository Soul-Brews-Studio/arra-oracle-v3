import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { loadTraceList, type TraceListQuery } from './api';
import { INITIAL_LIST, applyTyped, debounce, listReducer, type ListFilter } from './listState';
import { TracesListView } from './TracesListView';

export const TYPING_PAUSE_MS = 300;

/** Route /traces. Every filter change asks the server again from offset 0; Load more asks for the rows after the ones drawn. */
export function TracesList() {
  const [filter, setFilter] = useState<ListFilter>({ status: 'all', project: '', query: '' });
  const [text, setText] = useState('');
  const [projectText, setProjectText] = useState('');
  const [list, dispatch] = useReducer(listReducer, INITIAL_LIST);
  const latest = useRef(0);   // an answer for an earlier filter must not replace a later one

  async function run(q: TraceListQuery) {
    const mine = ++latest.current;
    const more = q.offset > 0;
    dispatch({ type: 'start', more });
    const res = await loadTraceList(q);
    if (mine !== latest.current) return;
    dispatch(res.ok ? { type: 'page', more, page: res.data } : { type: 'fail', more, message: res.message, code: res.status });
  }

  useEffect(() => { void run({ ...filter, offset: 0 }); }, [filter]);
  // the text and project filters wait for a pause in typing
  const typed = useMemo(() => debounce((q: string, p: string) => setFilter((f) => applyTyped(f, q, p)), TYPING_PAUSE_MS), []);
  useEffect(() => { typed(text, projectText); return typed.cancel; }, [text, projectText, typed]);

  return <TracesListView traces={list.rows} total={list.total} status={list.status} error={list.error} errorCode={list.errorCode}
    loadingMore={list.loadingMore} moreError={list.moreError}
    statusFilter={filter.status} project={projectText} query={text}
    onStatus={(s) => setFilter((f) => ({ ...f, status: s }))} onProject={setProjectText} onQuery={setText}
    onMore={() => void run({ ...filter, offset: list.rows.length })} />;
}
