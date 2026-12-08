-- The Studio header's space switcher counts live documents per source (self, or the hub:<name> they came from) on every
-- page load. idx_documents_tenant_superseded found the rows but not their origin, so the count read every document
-- row: 11.3 s cold on a 524k-document index (2026-12-07), longer than Bun keeps an unanswered connection open, so the
-- first header load after a restart lost its spaces. With origin and type in the index, the per-source count and the
-- per-space count (GET /api/stats?space=) read this index alone.
CREATE INDEX IF NOT EXISTS idx_documents_live_tenant_origin_type ON oracle_documents(superseded_by, tenant_id, origin, type);
