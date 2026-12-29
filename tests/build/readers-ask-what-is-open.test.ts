// Every read of the note rows leaves out the closed ones (src/indexer/closed-notes.ts): text that may be a private note's and lies
// in another space. A reader that forgets it shows such text, so each file that reads the table is here, with the number of its
// reads and of its questions. A new read, or a question taken out, fails the test: make it ask `openRows`, `openRow` or `closedAmong`,
// then put the new numbers here. The tables with the text are read tables too.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '../..');
const READ = /(?:FROM|JOIN)\s+(?:oracle_documents|oracle_fts\w*|oracle_document_content)\b|\b(?:from|\w*Join)\(\s*(?:schema\.)?oracleDocuments\b|\bftsContentIn\(|\b(?:query|prepare|get|all)\((?:FTS_CONTENT_BY_ID|FTS_BY_ID)\b/g;
const ASKS = /\b(openRows|openRow|closedAmong)\(/g;

/** They ask: 'reads/questions'. */
const ASKING: Record<string, string> = {
  'src/arra/graph.ts': '4/2', 'src/arra/search.ts': '5/2', 'src/arra/share-owner.ts': '2/1', 'src/arra/space.ts': '1/1', 'src/arra/vault.ts': '2/1',
  'src/content-types/api.ts': '2/2', 'src/dashboard/concept-counts.ts': '1/1', 'src/db/document-inventory.ts': '10/5',
  'src/db/document-stats.ts': '1/1', 'src/db/map3d-body.ts': '1/1', 'src/db/oracle-activity.ts': '1/1', 'src/indexer/jobs-shown.ts': '1/1',
  'src/indexer/private-docs.ts': '3/1', 'src/indexer/vault-scan.ts': '1/1', 'src/own/friend/me.ts': '2/1', 'src/own/friend/own-notes.ts': '3/1',
  'src/own/vectors.ts': '2/1', 'src/plugins/sdk/documents.ts': '1/1', 'src/routes/files/doc-get.ts': '1/1',
  'src/routes/files/doc-update.ts': '3/1', 'src/routes/files/tenant.ts': '1/1', 'src/routes/indexer/start.ts': '1/1', 'src/routes/learn/crud.ts': '4/1',
  'src/routes/learn/list.ts': '3/1', 'src/routes/search/all-spaces.ts': '4/2', 'src/routes/search/reflect.ts': '3/1',
  'src/routes/search/space-list.ts': '2/1', 'src/routes/search/tenant-search.ts': '6/4', 'src/routes/supersede/model.ts': '1/1',
  'src/routes/supersede/supersede-chain.ts': '3/3', 'src/routes/supersede/supersede-list.ts': '2/2', 'src/routes/vector/entity-boost.ts': '1/1',
  'src/routes/vector/indexer-source.ts': '1/2', 'src/routes/vector/tenant-filter-hits.ts': '1/1', 'src/scripts/index-model-rows.ts': '1/1',
  'src/search/blend.ts': '2/1', 'src/search/entity-coverage-count.ts': '4/2', 'src/search/filters-sql.ts': '2/2', 'src/search/fts-count.ts': '5/1',
  'src/search/keyword-pool.ts': '7/2', 'src/search/pointer-hydrate.ts': '2/1', 'src/search/supersede-status.ts': '1/1',
  'src/search/thai-words.ts': '3/1', 'src/server/handlers.ts': '8/4', 'src/server/vector-handlers/map.ts': '1/1',
  'src/server/vector-handlers/similar.ts': '2/3', 'src/server/vector-operations.ts': '1/1', 'src/tiers/chain.ts': '7/2', 'src/tiers/move.ts': '1/1',
  'src/tiers/queries.ts': '4/2', 'src/tiers/search.ts': '4/1', 'src/tiers/usage.ts': '2/2', 'src/tools/concepts.ts': '2/1', 'src/tools/list.ts': '3/2',
  'src/tools/read.ts': '2/1', 'src/tools/recap.ts': '1/1', 'src/tools/reflect.ts': '2/1', 'src/tools/search/fts.ts': '2/1', 'src/tools/stats.ts': '7/2',
  'src/tools/supersede.ts': '3/1', 'src/trace/doc-ids.ts': '1/1', 'src/vector/space-count.ts': '1/1', 'src/verify/handler.ts': '3/1',
};
/** They do not, because: */
const WHY: Array<[string, string[]]> = [
  ['an index run or a repair: it writes rows and shows none', [
    'src/arra/init-db.ts', 'src/arra/vault-index.ts', 'src/cli/commands/import.ts', 'src/cli/commands/seed.ts', 'src/huginn/sweep.ts', 'src/indexer/backup.ts',
    'src/indexer/changed-docs.ts', 'src/indexer/collect-own-area.ts', 'src/indexer/duplicate-marks.ts', 'src/indexer/duplicates-backfill.ts',
    'src/indexer/duplicates-mark.ts', 'src/indexer/index.ts', 'src/indexer/learn-doc-source.ts', 'src/indexer/mine.ts', 'src/indexer/other-tenants.ts',
    'src/indexer/reindex-state.ts', 'src/indexer/remove-documents.ts', 'src/indexer/replaced-notes.ts', 'src/indexer/retro-rekey-plan.ts', 'src/indexer/retro-rekey.ts',
    'src/indexer/skip-unchanged.ts', 'src/indexer/smart-delete.ts', 'src/indexer/takeover-guard.ts', 'src/scripts/fix-oracle-learn-project.ts',
    'src/scripts/index-model.ts', 'src/search/fts-write.ts', 'src/storage/drizzle-sqlite.ts', 'src/tiers/resolve-all.ts',
    'src/workers/entity-backfill.ts', 'src/workers/pointer-backfill-cli.ts', 'src/workers/pointer-backfill.ts', 'src/workers/thai-ner.ts',
  ]],
  ['makes or moves the list, or asks whose a row is', [
    'src/arra/init-from.ts', 'src/cli/commands/vectors-purge-private.ts', 'src/cli/notes/closed-by.ts', 'src/cli/notes/distilled.ts', 'src/cli/notes/full-backup.ts', 'src/cli/notes/give-back.ts',
    'src/cli/notes/give-to.ts', 'src/cli/notes/move-private.ts', 'src/cli/notes/ownerless.ts', 'src/cli/notes/private-files.ts',
    'src/cli/notes/spellings.ts', 'src/cli/notes/strays.ts', 'src/cli/notes/traces.ts', 'src/cli/notes/unnamed-files.ts', 'src/cli/notes/vector-files.ts', 'src/cli/okf/open-notes.ts',
    'src/indexer/closed-by-hand.ts', 'src/indexer/closed-notes.ts', 'src/indexer/find-closed.ts', 'src/indexer/first-indexed.ts', 'src/indexer/forget-private-ids.ts', 'src/indexer/named-file.ts', 'src/indexer/note-and-row.ts',
    'src/indexer/given-back.ts', 'src/indexer/held-ids.ts', 'src/indexer/index-copy.ts', 'src/indexer/leave-out.ts', 'src/indexer/left-for.ts', 'src/indexer/note-words.ts', 'src/indexer/other-space-notes.ts',
    'src/indexer/private-note-copies.ts', 'src/indexer/private-since.ts', 'src/indexer/row-source.ts', 'src/indexer/true-to-file.ts', 'src/indexer/vectors-to-remove.ts',
    'src/tools/file-owner.ts', 'src/tools/read-owner.ts', 'src/vault/private-copies.ts', 'src/vault/private-setting.ts',
  ]],
  ['the whole database for the person who holds the file, private spaces too', [
    'src/cli/commands/export-legacy.ts',
  ]],
  ['only numbers, for the health of the whole index or for the person who holds the file: no row', [
    'src/cli/notes/undo-loses.ts', 'src/cli/notes/without-file.ts', 'src/db/fts-counts-core.ts', 'src/server.ts',
  ]],
  ['kept for reference, no code runs it', [
    'src/indexer-preservation/legacy-fts-edge.part.ts', 'src/indexer-preservation/oracle-learn.part.ts',
    'src/indexer-preservation/project-isolation.part.ts', 'src/indexer-preservation/setup.ts',
  ]],
  ['jobs leave closed notes out by privateDocIds (src/indexer/private-docs.ts)', [
    'src/indexer/jobs-queue.ts', 'src/plugins/sdk/claimed-notes.ts', 'src/plugins/sdk/indexing.ts',
  ]],
  ['asks only whether an id or a path is taken, or whether a write of the caller may go on', [
    'src/plugins/sdk/documents-put.ts', 'src/plugins/sdk/documents-supersede.ts', 'src/routes/files/doc-create.ts', 'src/routes/health/tenant-stats.ts',
    'src/learn/mark-file.ts', 'src/routes/tiers/move.ts', 'src/tiers/sharing.ts', 'src/tools/learn.ts',
  ]],
  ['whose a document is, before it is indexed', [
    'src/routes/vector/vault-owner-filter.ts',
  ]],
  ['filters hits a search already asked about', [
    'src/search/bitemporal.ts', 'src/search/entity-ranking.ts',
  ]],
  ['how common a word is, for the shape of the query; the counts for a score come with the question of src/search/blend.ts', [
    'src/search/common-terms.ts',
  ]],
  ['the SQL itself: who runs it is on this list', [
    'src/search/fts-lookup.ts',
  ]],
  ['text for rows its callers picked with the question', [
    'src/search/list-content.ts',
  ]],
  ['adds fields to hits a search already asked about', [
    'src/search/row-fields.ts',
  ]],
  ['whether an id or a path is taken: a yes shows nothing, whose the file is is asked after it', [
    'src/server/indexed-source.ts',
  ]],
  ['writes that a note was read, after the read', [
    'src/tools/read-log.ts',
  ]],
  ['its ids went through src/search/filters-sql.ts', [
    'src/tools/search/vector.ts',
  ]],
  ['repeats the note the caller stored a moment ago', [
    'src/tools/tier-tool.ts',
  ]],
  ['an arra of your own (docs/OWN-ARRA.md): one space, whose rows were read from folders its owner named, without the files of a private space; opened only where the shell says which spaces are private (guard, src/own/app.ts)', [
    'src/own/again-look.ts', 'src/own/again-read.ts', 'src/own/agent-tools.ts', 'src/own/ask.ts', 'src/own/day-of-note.ts', 'src/own/folders.ts',
    'src/own/forget.ts', 'src/own/left-vectors.ts', 'src/own/look-at.ts', 'src/own/mend-vectors.ts', 'src/own/other-spaces.ts', 'src/own/put-aside.ts', 'src/own/read-folders.ts', 'src/own/search.ts',
    'src/own/what-no-file-knows.ts',
  ]],
];
const REASONS = Object.fromEntries(WHY.flatMap(([why, list]) => list.map((file) => [file, why])));

const files = ['src', 'cli/src'].flatMap((dir) => [...new Bun.Glob(`${dir}/**/*.ts`).scanSync(ROOT)]).sort();
const reads = new Map(files.flatMap((file) => { const text = readFileSync(path.join(ROOT, file), 'utf-8'), n = text.match(READ)?.length ?? 0; return n ? [[file, `${n}/${text.match(ASKS)?.length ?? 0}`] as const] : []; }));

test('the scan sees the readers', () => expect(reads.size).toBeGreaterThan(80));

test('every file that reads the rows is listed, as one that asks or with the reason it need not', () => {
  expect([...reads.keys()].filter((file) => !(file in ASKING) && !(file in REASONS))).toEqual([]);
  expect([...Object.keys(ASKING), ...Object.keys(REASONS)].filter((file) => !reads.has(file))).toEqual([]); // gone or renamed: take it out here
  expect(Object.keys(ASKING).filter((file) => file in REASONS)).toEqual([]);
});

test('a file that asks still does, and has no read nobody looked at', () => {
  for (const [file, n] of Object.entries(ASKING)) { expect([file, reads.get(file)]).toEqual([file, n]); expect([file, n]).not.toEqual([file, expect.stringMatching(/\/0$/)]); }
});
