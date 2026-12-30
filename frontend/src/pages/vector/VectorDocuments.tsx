// Vector documents: page through one collection's indexed rows, expand for content + metadata.
import { useEffect, useMemo, useState } from 'react';
import { EmptyState, UI, ZEBRA_ROW, ZEBRA_ROW_HOVER } from '@ui-oracle/shared-ui';
import { getDocuments, getIndexModels } from '../../api/vector';
import {
  docPreview, documentsStatus, DOCUMENTS_PAGE_LIMIT, normalizeVectorCollections, normalizeVectorDocuments, rowsLabel,
  type VectorDocCollection, type VectorDocument,
} from './lib/documents';
import { errorText, type LoadState } from './lib/types';
import { Field, Notice } from './ui';

export function VectorDocuments() {
  const [collections, setCollections] = useState<VectorDocCollection[]>([]);
  const [collection, setCollection] = useState('');
  const [docs, setDocs] = useState<VectorDocument[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [state, setState] = useState<LoadState>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    getIndexModels()
      .then((res) => {
        if (!active) return;
        const next = normalizeVectorCollections(res);
        setCollections(next);
        setCollection((cur) => cur || next[0]?.collection || '');
      })
      .catch((cause) => { if (active) setError(errorText(cause)); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!collection) return;
    let active = true;
    setState('loading');
    setError('');
    getDocuments(collection, page, DOCUMENTS_PAGE_LIMIT)
      .then((payload) => {
        if (!active) return;
        const next = normalizeVectorDocuments(payload, page, DOCUMENTS_PAGE_LIMIT);
        setDocs(next.documents);
        setTotal(next.total);
        setHasNext(next.hasNext);
        setExpanded(null);
        setState('ready');
      })
      .catch((cause) => {
        if (!active) return;
        setDocs([]);
        setTotal(0);
        setHasNext(false);
        setError(errorText(cause));
        setState('error');
      });
    return () => { active = false; };
  }, [collection, page]);

  const status = useMemo(() => documentsStatus(collection, state, page, docs.length, total), [collection, state, page, docs.length, total]);
  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-full max-w-md">
          <Field label="Collection">
            <select aria-label="Vector collection" className={UI.select} value={collection}
              onChange={(e) => { setCollection(e.target.value); setPage(1); }}>
              {collections.length ? collections.map((c) => (
                <option key={c.collection} value={c.collection}>{c.key} · {c.collection}{c.count !== undefined ? ` (${c.count})` : ''}</option>
              )) : <option value="">No collections loaded</option>}
            </select>
          </Field>
        </div>
        <span className="font-mono text-xs text-text-muted">page {page} · limit {DOCUMENTS_PAGE_LIMIT}</span>
      </div>
      <p className="font-mono text-[13px] text-text-secondary">{status}</p>
      {error && <Notice tone="err" title="Could not load vector documents.">{error}</Notice>}
      {state === 'ready' && docs.length === 0 ? (
        <EmptyState title={`No documents in ${collection}.`}>Build the collection from the Index tab.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-bg-card">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-border font-mono text-[11px] uppercase tracking-wider text-text-muted">
              <tr><th className="px-4 py-2.5">ID</th><th className="px-4 py-2.5">Type</th><th className="px-4 py-2.5">Source</th><th className="px-4 py-2.5">Preview</th></tr>
            </thead>
            <tbody aria-busy={state === 'loading'}>
              {docs.map((doc) => {
                const open = expanded === doc.id;
                return (
                  <tr key={doc.id} tabIndex={0} aria-expanded={open}
                    className={`cursor-pointer border-b border-border last:border-b-0 align-top ${ZEBRA_ROW_HOVER} ${ZEBRA_ROW}`}
                    onClick={() => toggle(doc.id)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(doc.id); } }}>
                    <td className="px-4 py-2.5 font-mono text-xs text-accent">{doc.id}</td>
                    <td className="px-4 py-2.5 text-text-secondary">{doc.type || '—'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-text-secondary break-all">{doc.source_file || '—'}</td>
                    <td className="px-4 py-2.5 text-text-secondary">
                      {open ? (
                        <div className="grid gap-2">
                          <p className="whitespace-pre-wrap text-text-primary">{doc.content}</p>
                          <pre className="overflow-x-auto rounded-lg bg-bg-secondary p-3 text-xs text-text-muted">{JSON.stringify(doc.metadata ?? {}, null, 2)}</pre>
                        </div>
                      ) : docPreview(doc.content)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex items-center justify-between gap-3">
        <button type="button" className={UI.btn} disabled={page <= 1 || state === 'loading'} onClick={() => setPage((p) => Math.max(1, p - 1))}>Previous</button>
        <span className="font-mono text-xs text-text-muted">{rowsLabel(page, DOCUMENTS_PAGE_LIMIT, total)}</span>
        <button type="button" className={UI.btn} disabled={!hasNext || state === 'loading'} onClick={() => setPage((p) => p + 1)}>Next</button>
      </div>
    </div>
  );
}
