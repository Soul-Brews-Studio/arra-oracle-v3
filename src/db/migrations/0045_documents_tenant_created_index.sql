-- GET /api/dashboard/growth counts documents per day with tenant_id = ? AND created_at in a window. No index
-- covered created_at, so every count walked all of the tenant's documents through idx_documents_tenant_valid_time
-- and read each row for its created_at: 7, 30 or 90 walks per call, on the server thread (seconds each on a
-- 524k-document index, 2026-12-07). With this index the grouped count in src/server/dashboard.ts is a range scan.
CREATE INDEX IF NOT EXISTS idx_documents_tenant_created ON oracle_documents(tenant_id, created_at);
