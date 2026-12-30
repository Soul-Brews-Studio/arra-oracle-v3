# Pages of a search

`GET /api/search` and the `oracle_search` tool make **one ordered list** per search, and every page is a slice of it
(`src/search/one-list.ts`, `src/routes/search/answer.ts`). Walking the pages with one `limit` gives every note of the list
once, and `total` is the same on every page.

## The order

| `sort` | the list |
|---|---|
| `relevance` | Page 1 is ranked inside the best 4 x `limit` rows. The rest of the widest pool follows. So the list depends on `limit`: walk with one `limit`. |
| `newest` | The whole answer, newest first. Page 1 holds the newest notes of the answer, also when they match weakly. |
| `tier` | The whole answer in the order of the tiers, best score first inside a tier. |

Notes found only by the words of a Thai question come last (`docs/thai-nlp.md`).

## What "the whole answer" is

It is the widest pool, not every match in the database:

- **`GET /api/search`, one space:** the best 200 rows of the fused keyword and meaning search, less the ones a hidden tier, a
  folded superseded note or a filter takes away. The default space shows one row per file, so there the keyword search gives
  the best part of each of the best 200 files, found among the best 10,000 matching parts, and the best 200 parts beside them
  (so a part that meaning search finds meets its keyword score). In a named space the keyword and the meaning search give up
  to 200 parts each.
- **`oracle_search`:** the best 100 of each search (`ORACLE_RETRIEVE_DEPTH`), or `limit` when that is more.
- **All spaces:** the pages go on past 200, up to offset 10,000. `newest` and `tier` sort the best 200 matches, then the
  next 200, and so on. They do not sort all matches at once.

So with more matches than that, `sort=newest` is the newest of the best matches, and a newer note that matches worse than the
200th is on no page.

With `asOf` in the default space, the filter runs after page 1 is cut. A page by relevance that it leaves short is filled from the
wider pool, so better-scoring rows can take a filled place and move a row further down.

## What the numbers mean

- **`total`** is the number of rows the pages hold, so a client can page to every row it counts. All spaces is the exception: past
  200 matches it counts the matches (with `space=`, those of that space), and hidden notes further down are not taken off.
- **`matched`** (`GET /api/search`, one space, not `mode=vector`) is how many parts of notes the keywords match. The neighbours
  that meaning search adds are not in it, so a word in no note gives `matched: 0` while a hybrid search still answers. It is larger
  than `total` when a file has several matching parts (the default space keeps the best one per file), when a tier or a filter
  hides rows, and when more matches than the pool holds. With `matchedCapped: true` it is "at least" (counting stops at 10,000).
  A note that only the words of a Thai question find is in `total` and not in `matched`. `space=` and `asOf` narrow it as they
  narrow the answer.
- Studio (Search page, command palette) and `arra-cli search` say "36 results · 300 matching parts" when `matched` is larger
  than `total`, and "36 results" otherwise: the two count different things. A plus means "at least".

## Cost

`GET /api/search` reads the keyword index once when page 1's pool holds every match, and twice otherwise. In the default space
that includes `limit` 50 and 100: page 1 is cut from a pool of parts, the rest from the pool of files. The vector store is asked
one time per search, for the widest pool (`src/search/nearest.ts`).
