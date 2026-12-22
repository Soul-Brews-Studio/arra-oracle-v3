# Copying the shared vector store from sqlite-vec to LanceDB (#3458)

Preparation only. Neither command changes the server's configuration or the source file. Switching the server over is a
separate step.

```
bun run src/cli/index.ts vectors copy-to-lance --from <vectors.db> --db <oracle.db> --to <dir> \
  (--private <a,b> | --no-private-spaces) [--collection <name>] [--model <collection>=<model>] [--apply]
bun run src/cli/index.ts vectors compare-lance --from <vectors.db> --db <oracle.db> --to <dir> \
  (--private <a,b> | --no-private-spaces) [--collection <name>]
```

## Copy

- **Dry run unless `--apply`.** It prints counts per collection and writes nothing.
- The source is opened read-only with plain SQLite: no sqlite-vec extension, no adapter. Stored vectors are copied as they
  are (float32); nothing is embedded again.
- Which spaces are private must be said: `ORACLE_PRIVATE_SPACES`, `--private`, or `--no-private-spaces`. A row is left out
  when its stored stamp names a private space or its note (in `--db`) lies in one. With a private space set, a row with no
  note whose metadata cannot be read is left out too. Left-out rows are counted by reason; their ids are never printed.
- A row present in only one of the source's two tables is invisible to sqlite-vec search; it is left out and counted.
- The model of each collection comes from `<vectors.db>.embedder-identity.json`, else from `--model`.
- `--to` gets one table per collection, `<collection>.model.json` (model, dimensions), `<collection>.copy.json` (marks the
  table as made by this command) and `.embedder-identity.json`. A table without the mark is never written over.
- Stop it and run it again: rows already there are not written; changed rows are replaced; rows gone from the source, or
  private by now, are removed and pruned from disk.
- At the end the id set and count of every collection must equal what was meant to be copied, and the source must not have
  changed meanwhile. Otherwise it names the collection and exits 1: run it again.
- Stop writers to the source for the last run before a switch: a text or vector changed during a run, with the same id, is
  only picked up by the next run.

## Compare

20 made-up questions (`src/vector/copy/questions.ts`) are embedded once per collection and asked of the old store (sqlite-vec
adapter) and the new one (LanceDB adapter), top 10. Rows the copy leaves out are dropped from the old answer.

sqlite-vec answers with the L2 distance, LanceDB with the cosine distance. For unit vectors `L2² / 2 = cosine`, so both
order the rows the same way.

**Tolerance, fixed before any measurement:**

1. Every stored vector has length 1 within `1e-4`. Otherwise the two metrics need not agree, and the compare fails.
2. Both answers have the same number of rows.
3. At each rank, the old distance as `L2² / 2` and the new cosine distance differ by at most `1e-5`.
4. At each rank the ids are equal, or the two ids are tied: their old distances (`L2² / 2`) differ by at most `1e-6`.

Any question outside this fails the command (exit 1) and names the collection and question number.

## Not the same after a switch

Distances change from L2 to cosine. The order is the same, but `score` (`src/vector/scoring.ts`, `1 - distance / 2`) gets
other numbers, so hybrid ranking can mix keyword and meaning hits differently. Decide this before switching.
