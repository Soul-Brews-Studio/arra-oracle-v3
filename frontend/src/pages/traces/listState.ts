import type { TraceListPage } from './api';
import type { TraceSummary } from './types';

/** The Traces list as data: what is drawn, and how the last ask for the first page or for more went. */
export interface ListState {
  rows: TraceSummary[];
  total: number;
  status: 'loading' | 'ready' | 'error';
  /** The first page could not be read: the server's words and the HTTP status (0 = no answer). */
  error: string;
  errorCode: number;
  loadingMore: boolean;
  /** Load more could not be read: the rows already drawn stay, this says why no more came. */
  moreError: string;
}

export type ListAction =
  | { type: 'start'; more: boolean }
  | { type: 'page'; more: boolean; page: TraceListPage }
  | { type: 'fail'; more: boolean; message: string; code: number };

export const INITIAL_LIST: ListState = { rows: [], total: 0, status: 'loading', error: '', errorCode: 0, loadingMore: false, moreError: '' };

export function listReducer(s: ListState, a: ListAction): ListState {
  switch (a.type) {
    case 'start':
      return a.more ? { ...s, loadingMore: true, moreError: '' } : { ...s, status: 'loading', error: '', errorCode: 0, moreError: '' };
    case 'page': {
      const rows = a.more ? [...s.rows, ...a.page.traces.filter((n) => !s.rows.some((o) => o.traceId === n.traceId))] : a.page.traces;
      return { ...s, rows, total: a.page.total, status: 'ready', loadingMore: false, moreError: '' };
    }
    case 'fail':
      return a.more
        ? { ...s, loadingMore: false, moreError: a.message || String(a.code) }
        : { ...INITIAL_LIST, status: 'error', error: a.message, errorCode: a.code };
  }
}

export interface ListFilter { status: string; project: string; query: string }

/** The typed text and project as the filter, or the same filter object when nothing changed (no new request). */
export function applyTyped(f: ListFilter, text: string, project: string): ListFilter {
  const p = project.trim();
  return f.query === text && f.project === p ? f : { ...f, query: text, project: p };
}

/** `fn` once, `ms` after the last call, with the last call's arguments. `cancel` drops a call still waiting. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const call = (...args: A) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), ms); };
  return Object.assign(call, { cancel: () => clearTimeout(timer) });
}
