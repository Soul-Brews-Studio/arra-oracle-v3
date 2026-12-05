-- Optional Thai NLP (OpenThai2.0-NLP-Core-Lite, src/nlp/openthai). Both tables are caches of what the model
-- said, so the index and search paths can read them synchronously and never run the model themselves.
-- oracle_thai_entities: the named entities the background worker found in a document (src/workers/thai-ner.ts),
-- merged into oracle_entity_links. content_hash says which text they were read from.
CREATE TABLE IF NOT EXISTS oracle_thai_entities (
  document_id TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT DEFAULT 'default' NOT NULL,
  content_hash TEXT NOT NULL,
  entities TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_thai_entities_tenant ON oracle_thai_entities (tenant_id);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS oracle_thai_entities_delete
AFTER DELETE ON oracle_documents
BEGIN
  DELETE FROM oracle_thai_entities WHERE document_id = OLD.id;
END;
--> statement-breakpoint
-- oracle_thai_segments: sentence and clause ends of one long Thai line (by the line's hash), so the chunker can
-- cut vector chunks between sentences instead of every N characters (src/nlp/thai-chunks.ts).
CREATE TABLE IF NOT EXISTS oracle_thai_segments (
  text_hash TEXT PRIMARY KEY NOT NULL,
  sentence_ends TEXT NOT NULL,
  clause_ends TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
