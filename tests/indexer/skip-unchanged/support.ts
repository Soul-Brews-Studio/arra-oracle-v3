/**
 * Fixtures for the skip-unchanged tests (migration 0056, src/indexer/skip-unchanged.ts). The vault and the database
 * live in a temp directory: ORACLE_DATA_DIR and ORACLE_DB_PATH point into it (queue/support/harness.ts), so the live
 * data directory is never read or written.
 */
import { exec, makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning, type Harness } from '@tests/indexer/queue/support/harness.ts';

export { exec, makeHarness, restoreHarness, rows, runIndex, writeCollections, writeLearning };
export type { Harness };

export const TWO_SECTIONS = '---\ntitle: Two parts\n---\n## First part\nThe first part says the API keeps notes.\n## Second part\nThe second part says the DB keeps rows.\n';

/** A vault of three learnings; one carries a file time (created) in its frontmatter, two have none. */
export function writeVault(h: Harness): void {
  writeLearning(h, '2026-12-01_alpha.md', '# Alpha\n\nAlpha is a plain note about the indexer and how a re-read behaves.\n');
  writeLearning(h, '2026-12-02_beta.md', '---\ntitle: Beta\ncreated: 2026-12-02\n---\nBeta carries its own time in the frontmatter and a note about FTS5.\n');
  writeLearning(h, '2026-12-03_two.md', TWO_SECTIONS);
}

export const pause = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything a re-read could rewrite: rows (all columns), FTS rows with their rowids, links, pointers, jobs. */
export function state(h: Harness) {
  return {
    docs: rows(h.dbPath, 'SELECT * FROM oracle_documents ORDER BY id'),
    fts: rows(h.dbPath, 'SELECT rowid, id, content FROM oracle_fts ORDER BY id'),
    links: rows(h.dbPath, 'SELECT * FROM oracle_entity_links ORDER BY 1, 2, 3'),
    pointers: rows(h.dbPath, 'SELECT id, doc_ids, updated_at FROM oracle_pointer_index ORDER BY id'),
    jobs: rows(h.dbPath, 'SELECT id, doc_id, model_key, status FROM indexing_jobs ORDER BY id'),
  };
}

export const doc = (h: Harness, id: string) => rows<Record<string, unknown>>(h.dbPath, `SELECT * FROM oracle_documents WHERE id = '${id}'`)[0];

/** The ids of the rows of one file (its name is part of the id and of source_file), in order. */
export const idsOf = (h: Harness, file: string): string[] => rows<{ id: string }>(h.dbPath, `SELECT id FROM oracle_documents WHERE source_file LIKE '%${file}' ORDER BY id`).map((r) => r.id);
