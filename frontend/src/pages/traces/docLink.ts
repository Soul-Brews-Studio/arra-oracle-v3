import type { FoundFile, FoundRef } from './types';

// A document id is `<type>_<date>_<slug>` (learning_2026-12-21_x): one token, no slash, no extension.
const DOC_ID = /^[a-z][a-z0-9-]*_\d{4}-\d{2}-\d{2}[\w.-]*$/i;

export interface FoundItem { key: string; text: string; docId: string | null; searchTerm: string }

export function looksLikeDocId(s: string): boolean {
  return !s.includes('/') && !/\.\w{1,5}$/.test(s) && DOC_ID.test(s);
}

const base = (p: string) => (p.split('/').pop() ?? p).replace(/\.md$/, '');

/** One found entry as a row: its text, the document it opens (`id`, or a path that is one), and the term to search when it has none. */
export function foundItem(entry: FoundRef | FoundFile, index: number): FoundItem {
  if (typeof entry === 'string') {
    const id = looksLikeDocId(entry) ? entry : null;
    return { key: `${index}:${entry}`, text: entry, docId: id, searchTerm: base(entry) };
  }
  const text = entry.path ?? ('title' in entry && entry.title ? entry.title : entry.id ?? '');
  const id = typeof entry.id === 'string' && entry.id ? entry.id : looksLikeDocId(text) ? text : null;
  return { key: `${index}:${text}`, text, docId: id, searchTerm: base(text) };
}

export const docHref = (id: string) => `/doc/${encodeURIComponent(id)}`;
export const searchHref = (term: string) => `/search?q=${encodeURIComponent(term)}`;
