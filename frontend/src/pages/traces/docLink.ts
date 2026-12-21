import type { FoundFile, FoundRef } from './types';

// A document id is `<type>_<date>_<slug>` (learning_2026-12-21_x): one token, no slash, no extension.
const DOC_ID = /^[a-z][a-z0-9-]*_\d{4}-\d{2}-\d{2}[\w.-]*$/i;

export interface FoundItem { key: string; text: string; docId: string | null; searchTerm: string }

export function looksLikeDocId(s: string): boolean {
  return !s.includes('/') && !/\.\w{1,5}$/.test(s) && DOC_ID.test(s);
}

const base = (p: string) => (p.split('/').pop() ?? p).replace(/\.md$/, '');

/**
 * One found entry as a row: its text, the document it opens, and the term to search when it opens none. The
 * document is, in order: the entry's own `id`, the id the server resolved for its path (`docIds`, from
 * GET /api/traces/:id/doc-ids: oracle_trace stores paths, never ids), or the text itself when it is an id.
 */
export function foundItem(entry: FoundRef | FoundFile, index: number, docIds: Record<string, string> = {}): FoundItem {
  if (typeof entry === 'string') {
    const id = docIds[entry] ?? (looksLikeDocId(entry) ? entry : null);
    return { key: `${index}:${entry}`, text: entry, docId: id, searchTerm: base(entry) };
  }
  const text = entry.path ?? ('title' in entry && entry.title ? entry.title : entry.id ?? '');
  const own = typeof entry.id === 'string' && entry.id ? entry.id : null;
  const id = own ?? (entry.path ? docIds[entry.path] : undefined) ?? (looksLikeDocId(text) ? text : null);
  return { key: `${index}:${text}`, text, docId: id, searchTerm: base(text) };
}

export const docHref = (id: string) => `/doc/${encodeURIComponent(id)}`;
export const searchHref = (term: string) => `/search?q=${encodeURIComponent(term)}`;

/**
 * The web page of a trace's project: `owner/repo`, `github.com/owner/repo` or a full URL. Null when there is no
 * project. Commit and issue links both start here, so `owner/repo` never becomes `https://owner/repo`.
 */
export function repoUrl(project: string | null | undefined): string | null {
  const p = project?.trim().replace(/\/+$/, '').replace(/\.git$/, '');
  if (!p) return null;
  if (/^https?:\/\//i.test(p)) return p;
  return `https://${/^[\w.-]+\.[a-z]{2,}\//i.test(p) ? p : `github.com/${p}`}`;
}

export const commitUrl = (project: string | null | undefined, hash: string) => { const r = repoUrl(project); return r && hash ? `${r}/commit/${hash}` : null; };
export const issueUrl = (project: string | null | undefined, n: number) => { const r = repoUrl(project); return r ? `${r}/issues/${n}` : null; };
