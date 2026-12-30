-- oracle_fts.id is UNINDEXED: every lookup by document id scanned the whole FTS table (issues #3098 #3025
-- #3062 #3039 #2930 #3114). Index the FTS5 content shadow table's id column (c0) so those lookups are index
-- searches, and rewrite the two sync triggers from 0032 to find the FTS row by rowid through that index.
-- See src/search/fts-lookup.ts.
--
-- The index itself is made at every open (ensureFtsIdIndex) and no longer here: from 3.55.0 on, SQLite refuses an index on a
-- shadow table in the defensive mode that bun opens every database in, and the refusal stopped the start of each new database.
-- A database that ran this file before keeps its index: the ledger knows the file by its time, and it does not run again.
DROP TRIGGER IF EXISTS oracle_documents_fts_delete_sync;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS oracle_documents_fts_delete_sync
AFTER DELETE ON oracle_documents
BEGIN
  DELETE FROM oracle_fts WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 = OLD.id);
END;
--> statement-breakpoint
DROP TRIGGER IF EXISTS oracle_documents_fts_concepts_sync;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS oracle_documents_fts_concepts_sync
AFTER UPDATE OF concepts ON oracle_documents
WHEN NEW.concepts IS NOT OLD.concepts
BEGIN
  UPDATE oracle_fts SET concepts = NEW.concepts
   WHERE rowid IN (SELECT id FROM oracle_fts_content WHERE c0 = NEW.id);
END;
