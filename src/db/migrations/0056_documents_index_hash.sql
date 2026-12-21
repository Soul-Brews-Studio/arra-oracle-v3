-- Skip unchanged documents on a re-read (src/indexer/skip-unchanged.ts): index_hash is a fingerprint of everything the
-- indexer derives from a file for one chunk (text as stored, concepts, type, source file, project, provenance).
-- NULL = never stamped (every row before this migration), '' = a write started and its pointers/jobs may be incomplete.
-- Additive only, on purpose: src/storage/migration-repair.ts can then adopt a database that already has the column.
-- Hand-written like 0045/0050/0055: the journal tail has no meta snapshot since 0030.
ALTER TABLE `oracle_documents` ADD COLUMN `index_hash` text;
