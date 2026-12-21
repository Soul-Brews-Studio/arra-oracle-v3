/**
 * Reason strings the indexer writes into `oracle_documents.superseded_reason`.
 *
 * A re-read may only undo a mark it made itself: a person's `oracle_supersede`, `oracle_verify` or soft delete
 * carries another reason and must survive an upsert of the same id (reindex-state.ts, write-doc.ts,
 * learn-doc-source.ts compare against this constant in SQL).
 */
export const REINDEX_REASON = 'superseded by indexer reindex';
