-- The newest indexed_at (the dashboard summary's last_indexed, /api/health's document stats) had no index: MAX(indexed_at)
-- read every document row, 8.5 s cold on a 524k-document index (2026-12-07). With this index a tenant's newest time is
-- one seek, and the newest time across tenants (src/db/document-inventory.ts) reads this index alone.
CREATE INDEX IF NOT EXISTS idx_documents_tenant_indexed ON oracle_documents(tenant_id, indexed_at);
