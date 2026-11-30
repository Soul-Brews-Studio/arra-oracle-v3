-- Thai text is word-segmented before it goes into oracle_fts (porter unicode61 cannot find Thai words),
-- so the FTS row no longer holds the document's own bytes. Keep the original here, only for rows whose
-- text segmentation changed; readers COALESCE it over the FTS text. See src/search/fts-write.ts and
-- src/search/fts-lookup.ts. Existing rows keep their old Thai recall until they are reindexed.
CREATE TABLE IF NOT EXISTS oracle_document_content (
  id TEXT PRIMARY KEY NOT NULL,
  content TEXT NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS oracle_document_content_delete
AFTER DELETE ON oracle_documents
BEGIN
  DELETE FROM oracle_document_content WHERE id = OLD.id;
END;
