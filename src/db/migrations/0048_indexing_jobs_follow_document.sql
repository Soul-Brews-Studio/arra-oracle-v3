-- A deleted document takes its vector jobs with it (database audit 2026-12-08).
-- 18,498 pending rows in indexing_jobs pointed at 6,166 documents that no longer existed: nothing removed a job
-- when its document went, and the file watcher reads "has a pending job" as "already queued" (file-watcher.ts).
CREATE TRIGGER IF NOT EXISTS oracle_documents_jobs_delete
AFTER DELETE ON oracle_documents
BEGIN
  DELETE FROM indexing_jobs WHERE doc_id = OLD.id;
END;
